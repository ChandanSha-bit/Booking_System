const express = require("express");
const router = express.Router();

const Seat = require("./seat.controller");
const authMiddleware = require("../../common/middlewares/auth.middleware");

router.get("/:showId", Seat.getAvailableSeat);
router.post("/:showId/lock", authMiddleware, Seat.lockSeat);

module.exports = router;