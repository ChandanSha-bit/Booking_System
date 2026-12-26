const express = require("express");
const router = express.Router();

const Payments = require("./payments.controller");
const idempotencyCheck = require("../../common/middlewares/idempotency.middleware");
const { paymentLimit } = require("../../common/middlewares/rateLimit.middleware");

router.post(
  "/create-order/:bookingId",
  paymentLimit,
  idempotencyCheck,
  Payments.createOrder
);

router.post(
  "/verify-payment/:bookingId",
  paymentLimit,
  idempotencyCheck,
  Payments.verifyOrder
);

module.exports = router;