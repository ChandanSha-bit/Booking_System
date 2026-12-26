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
