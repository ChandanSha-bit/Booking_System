const mongoose = require("mongoose");
const Booking = require("./booking.model");
const Seat = require("../seat/seat.model");
const AppError = require("../../common/utils/global.error");
const { redisClient } = require("../../config/redis.config");
const releaseLock = require("../../common/utils/releaseLock");
const {
  availableSeatsKey,
  seatLockKey,
} = require("../../common/utils/cacheKeys");

exports.confirmBookingService = async (showId, userId) => {
  if (
    !mongoose.Types.ObjectId.isValid(showId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new AppError("Not a valid ID", 400);
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  let lockedSeats = [];

  try {
    lockedSeats = await Seat.find({
      showId,
      lockedBy: userId,
      isLocked: true,
      isBooked: false,
      lockExpiresAt: { $gt: new Date() },
    }).session(session);

    if (!lockedSeats || lockedSeats.length === 0) {
      throw new AppError("Seats are not locked or lock has expired", 400);
    }

    let totalPrice = 0;
    const seatNumbers = [];
    for (const seat of lockedSeats) {
      totalPrice += seat.price;
      seatNumbers.push(seat.seatNumber);
    }

    const updateResult = await Seat.updateMany(
      {
        showId,
        lockedBy: userId,
        isLocked: true,
        isBooked: false,
        seatNumber: { $in: seatNumbers },
      },
      {
        $set: {
          isBooked: true,
          isLocked: false,
          lockedBy: null,
          lockExpiresAt: null,
        },
      },
      { session }
    );

    if (updateResult.modifiedCount !== lockedSeats.length) {
      throw new AppError("Some seats could not be confirmed, please retry", 409);
    }

    const [booking] = await Booking.create(
      [
        {
          showId,
          userId,
          seats: seatNumbers,
          totalPrice,
          bookingStatus: "CONFIRMED",
        },
      ],
      { session }
    );

    await session.commitTransaction();

    // Release Redis locks and clear cached seats after DB commit
    await Promise.all(
      lockedSeats.map((seat) =>
        releaseLock(seatLockKey(showId, seat.seatNumber))
      )
    );
    await redisClient.del(availableSeatsKey(showId));

    return booking;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    await session.endSession();
  }
};
