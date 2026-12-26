const mongoose = require("mongoose");
const Seat = require("./seat.model");
const Show = require("../show/show.model");
const AppError = require("../../common/utils/global.error");
const { redisClient } = require("../../config/redis.config");
const releaseLock = require("../../common/utils/releaseLock");
const {
  availableSeatsKey,
  seatLockKey,
} = require("../../common/utils/cacheKeys");

exports.getAvailableSeatService = async (showId) => {
  if (!mongoose.Types.ObjectId.isValid(showId)) {
    throw new AppError("Invalid show id", 400);
  }

  const cacheKey = availableSeatsKey(showId);

  const cachedSeats = await redisClient.get(cacheKey);
  if (cachedSeats) {
    console.log("cache hit");
    return JSON.parse(cachedSeats);
  }

  console.log("cache miss");

  const show = await Show.findById(showId);

  if (!show) {
    throw new AppError("Show not found", 404);
  }

  const seats = await Seat.find({
    showId,
    isBooked: false,
    $or: [
      { isLocked: false },
      { lockExpiresAt: { $lte: new Date() } },
    ],
  })
    .select("seatNumber price")
    .sort({ seatNumber: 1 });

  if (seats.length === 0) {
    throw new AppError("No available seats", 404);
  }

  await redisClient.set(cacheKey, JSON.stringify(seats), {
    EX: 2 * 60,
  });

  return seats;
};

exports.lockSeatService = async ({ user, seats, showId }) => {
  if (!user) {
    throw new AppError("Login first", 401);
  }

  if (!mongoose.Types.ObjectId.isValid(showId)) {
    throw new AppError("Invalid show id", 400);
  }

  if (!Array.isArray(seats) || seats.length === 0) {
    throw new AppError("Seats are empty", 400);
  }

  const uniqueSeats = [...new Set(seats)];

  const seatDocs = await Seat.find({
    showId,
    seatNumber: { $in: uniqueSeats },
  });

  if (seatDocs.length !== uniqueSeats.length) {
    throw new AppError("Some seats do not exist", 404);
  }

  for (const seat of seatDocs) {
    if (seat.isBooked) {
      throw new AppError(`Seat ${seat.seatNumber} is already booked`, 409);
    }
  }

  const expiryTime = new Date(Date.now() + 5 * 60 * 1000);
  const acquiredLocks = [];
  const lockedSeatIds = [];

  try {
    for (const seat of seatDocs) {
      const lockKey = seatLockKey(showId, seat.seatNumber);

      const lockSeat = await redisClient.set(lockKey, user._id.toString(), {
        NX: true,
        EX: 300,
      });

      if (!lockSeat) {
        throw new AppError(`Seat ${seat.seatNumber} is already locked`, 409);
      }

      acquiredLocks.push(lockKey);

      await Seat.updateOne(
        {
          _id: seat._id,
          isBooked: false,
        },
        {
          $set: {
            isLocked: true,
            lockedBy: user._id,
            lockExpiresAt: expiryTime,
          },
        }
      );

      lockedSeatIds.push(seat._id);
    }
  } catch (err) {
    // Roll back any locks already acquired so seats are not stuck for 5 minutes
    if (lockedSeatIds.length > 0) {
      await Seat.updateMany(
        { _id: { $in: lockedSeatIds }, lockedBy: user._id },
        {
          $set: {
            isLocked: false,
            lockedBy: null,
            lockExpiresAt: null,
          },
        }
      );
    }
    await Promise.all(acquiredLocks.map((key) => releaseLock(key)));
    throw err;
  }

  // Clear cached available seats since these seats are now locked
  await redisClient.del(availableSeatsKey(showId));

  const updatedSeats = await Seat.find({
    showId,
    seatNumber: { $in: uniqueSeats },
  });

  return updatedSeats;
};