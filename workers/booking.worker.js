const { Worker } = require("bullmq");

const Seat = require("../modules/seat/seat.model");
const Booking = require("../modules/booking/booking.model");
const AppError = require("../common/utils/global.error");
const mongoose = require("mongoose");
const logger = require("../common/logger/logger");
const { redisClient } = require("../config/redis.config");
const releaseLock = require("../common/utils/releaseLock");
const {
  availableSeatsKey,
  seatLockKey,
} = require("../common/utils/cacheKeys");

const worker = new Worker(
  "bookingQueue",
  async (job) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const { bookingId } = job.data;
      console.log(`processing booking : ${bookingId}`);

      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) {
        throw new AppError("booking not found", 404);
      }

      // Idempotency guard: if already confirmed on a previous retry, skip safely
      if (booking.bookingStatus === "CONFIRMED") {
        await session.abortTransaction();
        return;
      }

      await Seat.updateMany(
        {
          seatNumber: { $in: booking.seats },
          showId: booking.showId,
        },
        {
          $set: {
            isBooked: true,
            isLocked: false,
            lockedBy: null,
            lockExpiresAt: null,
          },
        },
        {
          session,
        },
      );

      await Booking.findOneAndUpdate(
        {
          _id: bookingId,
        },
        {
          $set: {
            bookingStatus: "CONFIRMED",
          },
        },
        {
          new: true,
          session,
        },
      );

      await session.commitTransaction();
      console.log(`Booking confirmed: ${bookingId}`);

      // Release Redis locks and invalidate seat cache after commit
      await Promise.all(
        booking.seats.map((seatNumber) =>
          releaseLock(seatLockKey(booking.showId, seatNumber)),
        ),
      );
      await redisClient.del(availableSeatsKey(booking.showId));
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      await session.endSession();
    }
  },
  {
    connection: {
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: Number(process.env.REDIS_PORT) || 6379,
    },
  },
);

worker.on("completed", (job) => {
  console.log(`job ${job.id} completed`);
});

worker.on("failed", (job, err) => {
  logger.error({
    jobId: job?.id,
    bookingId: job?.data?.bookingId,
    queue: job?.queueName,
    error: err.message,
  });
  console.log(`Job failed: ${err.message}`);
});

if (require.main === module) {
  require("dotenv").config();
  const connectDB = require("../config/db.config");
  const { connectRedis } = require("../config/redis.config");

  (async () => {
    try {
      await connectDB();
      await connectRedis();
      console.log("Booking worker started in standalone mode");
    } catch (err) {
      console.error("Worker startup failed:", err);
      process.exit(1);
    }
  })();
}

module.exports = worker;
