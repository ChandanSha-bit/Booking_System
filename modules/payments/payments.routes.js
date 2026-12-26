const express = require("express");
const router = express.Router();

const Payments = require("./payments.controller");
const authMiddleware = require("../../common/middlewares/auth.middleware");
const idempotencyCheck = require("../../common/middlewares/idempotency.middleware");
const { paymentLimit } = require("../../common/middlewares/rateLimit.middleware");

router.post(
  "/create-order/:bookingId",
  authMiddleware,
  paymentLimit,
  idempotencyCheck,
  Payments.createOrder
);

router.post(
  "/verify-payment/:bookingId",
  authMiddleware,
  paymentLimit,
  idempotencyCheck,
  Payments.verifyOrder
);

// Server-to-server webhook called by Razorpay (verified via HMAC signature, not JWT)
router.post("/webhook", Payments.webhookHandler);

module.exports = router;