const express = require("express");
const router = express.Router();

const Seat = require("./seat.controller");

router.get("/:showId", Seat.getAvailableSeat);
router.post("/:showId/lock", Seat.lockSeat);

module.exports = router;