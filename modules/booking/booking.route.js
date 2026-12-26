const express = require("express");
const router = express.Router();

const Booking = require("./booking.controller");
const authMiddleware = require("../../common/middlewares/auth.middleware");

router.post("/:showId", authMiddleware, Booking.confirmBooking);

module.exports = router;