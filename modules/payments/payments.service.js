require("dotenv").config();
const crypto = require("crypto");
const mongoose = require("mongoose");
const AppError = require("../../common/utils/global.error");
const Payment = require("./payments.model");
const razorpay = require("../../config/razorpay.config");
const Booking = require("../booking/booking.model");
const Seat = require("../seat/seat.model");
const bookingQueue = require("../../queues/booking.queue");
const releaseLock = require("../../common/utils/releaseLock");
const { redisClient } = require("../../config/redis.config");
const {
  availableSeatsKey,
  seatLockKey,
} = require("../../common/utils/cacheKeys");

exports.createOrderService = async (bookingId, amount, userId) => {
  if (
    !mongoose.Types.ObjectId.isValid(bookingId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new AppError("Invalid booking or user ID", 400);
  }

  if (amount === undefined || typeof amount !== "number" || amount < 1) {
    throw new AppError("Amount is not valid", 400);
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError("Booking not found", 404);
  }

  const order = await razorpay.orders.create({
    amount: Math.round(amount * 100),
    currency: "INR",
    receipt: `RZP-${Date.now()}`,
  });

  await Payment.create({
    bookingId,
    userId,
    amount,
    currency: "INR",
    paymentStatus: "PENDING",
    razorpay_order_id: order.id,
  });

  return order;
};

exports.verifyPaymentService = async (
  RZP_ORDER_ID,
  RZP_PAYMENT_ID,
  RZP_SIGNATURE,
  bookingId,
  paymentMethod
) => {
  if (!RZP_ORDER_ID || !RZP_PAYMENT_ID || !RZP_SIGNATURE) {
    throw new AppError("All fields are required", 400);
  }

  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw new AppError("Invalid booking ID", 400);
  }

  const bookingExists = await Booking.findById(bookingId);

  if (!bookingExists) {
    throw new AppError("Booking doesn't exist", 404);
  }

  const paymentExists = await Payment.findOne({ bookingId });

  if (!paymentExists) {
    throw new AppError("Payment record not found", 404);
  }

  const sign = `${RZP_ORDER_ID}|${RZP_PAYMENT_ID}`;

  const expectedSign = crypto
    .createHmac("sha256", process.env.RZP_KEY_SECRET)
    .update(sign.toString())
    .digest("hex");

  // Use timing-safe comparison to prevent timing attacks
  const expectedBuf = Buffer.from(expectedSign, "utf8");
  const receivedBuf = Buffer.from(String(RZP_SIGNATURE), "utf8");
  const isSignatureValid =
    expectedBuf.length === receivedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, receivedBuf);

  const paymentStatus = isSignatureValid ? "SUCCESS" : "FAILED";

  const payment = await Payment.findOneAndUpdate(
    {
      bookingId,
    },
    {
      $set: {
        paymentStatus,
        paymentMethod,
        razorpay_order_id: RZP_ORDER_ID,
        razorpay_payment_id: RZP_PAYMENT_ID,
        razorpay_signature: RZP_SIGNATURE,
      },
    },
    {
      new: true,
    }
  );

  if (paymentStatus === "SUCCESS") {
    await bookingQueue.add(
      "confirm-booking",
      {
        bookingId,
      },
      {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 2000,
        },
        removeOnComplete: true,
        removeOnFail: false,
      }
    );
  }

  if (paymentStatus === "FAILED") {
    bookingExists.bookingStatus = "FAILED";
    await Seat.updateMany(
      {
        showId: bookingExists.showId,
        seatNumber: {
          $in: bookingExists.seats,
        },
      },
      {
        $set: {
          isBooked: false,
          isLocked: false,
          lockedBy: null,
          lockExpiresAt: null,
        },
      }
    );

    await bookingExists.save();
    await Promise.all(
      bookingExists.seats.map((seat) =>
        releaseLock(seatLockKey(bookingExists.showId, seat))
      )
    );

    await redisClient.del(availableSeatsKey(bookingExists.showId));
  }

  return payment;
};

exports.handleWebhookService = async (rawBody, signature, payload) => {
  const webhookSecret = process.env.RZP_WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new AppError("Webhook secret is not configured", 500);
  }

  if (!signature || !rawBody) {
    throw new AppError("Missing webhook signature or body", 400);
  }

  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedSignature, "utf8");
  const receivedBuf = Buffer.from(String(signature), "utf8");
  const isValid =
    expectedBuf.length === receivedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, receivedBuf);

  if (!isValid) {
    throw new AppError("Invalid webhook signature", 400);
  }

  const event = payload?.event;
  const paymentEntity = payload?.payload?.payment?.entity;
  const orderId = paymentEntity?.order_id;
  const paymentId = paymentEntity?.id;

  if (!orderId) {
    return { ignored: true, reason: "No order_id in payload" };
  }

  const payment = await Payment.findOne({ razorpay_order_id: orderId });
  if (!payment) {
    return { ignored: true, reason: "Payment record not found" };
  }

  if (event === "payment.captured") {
    // Idempotency: if already marked SUCCESS, do not enqueue duplicate confirmation job
    if (payment.paymentStatus === "SUCCESS") {
      return { processed: true, status: "ALREADY_SUCCESS" };
    }

    await Payment.findOneAndUpdate(
      { _id: payment._id },
      {
        $set: {
          paymentStatus: "SUCCESS",
          razorpay_payment_id: paymentId,
        },
      }
    );

    await bookingQueue.add(
      "confirm-booking",
      { bookingId: payment.bookingId.toString() },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: true,
        removeOnFail: false,
      }
    );

    return { processed: true, status: "SUCCESS" };
  }

  if (event === "payment.failed") {
    if (payment.paymentStatus === "SUCCESS") {
      return { ignored: true, reason: "Payment already succeeded" };
    }

    await Payment.findOneAndUpdate(
      { _id: payment._id },
      {
        $set: {
          paymentStatus: "FAILED",
          razorpay_payment_id: paymentId,
        },
      }
    );

    const booking = await Booking.findById(payment.bookingId);
    if (booking && booking.bookingStatus !== "CONFIRMED") {
      booking.bookingStatus = "FAILED";
      await Seat.updateMany(
        { showId: booking.showId, seatNumber: { $in: booking.seats } },
        {
          $set: {
            isBooked: false,
            isLocked: false,
            lockedBy: null,
            lockExpiresAt: null,
          },
        }
      );
      await booking.save();

      await Promise.all(
        booking.seats.map((seat) =>
          releaseLock(seatLockKey(booking.showId, seat))
        )
      );
      await redisClient.del(availableSeatsKey(booking.showId));
    }

    return { processed: true, status: "FAILED" };
  }

  return { ignored: true, event };
};
