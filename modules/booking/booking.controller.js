const { confirmBookingService } = require("./booking.service");
const asyncHandler = require("../../common/utils/asyncWrapper");
const AppError = require("../../common/utils/global.error");

exports.confirmBooking = asyncHandler(async (req, resp, next) => {
  if (!req.user?._id) {
    throw new AppError("Login first", 401);
  }

  const userId = req.user._id;
  const { showId } = req.params;

  const booking = await confirmBookingService(showId, userId);

  return resp.status(200).json({
    success: true,
    message: "Booking confirmed",
    data: booking,
  });
});