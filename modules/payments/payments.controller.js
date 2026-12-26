const asyncWrapper = require("../../common/utils/asyncWrapper");
const AppError = require("../../common/utils/global.error");
const {
  createOrderService,
  verifyPaymentService,
  handleWebhookService,
} = require("./payments.service");

const createOrder = asyncWrapper(async (req, resp, next) => {
  if (!req.user?._id) {
    throw new AppError("Login first", 401);
  }

  const { bookingId } = req.params;
  const { amount } = req.body;

  const order = await createOrderService(bookingId, amount, req.user._id);

  return resp.status(201).json({
    success: true,
    message: "order created",
    data: order,
  });
});

const verifyOrder = asyncWrapper(async (req, resp, next) => {
  const { bookingId } = req.params;
  const { RZP_ORDER_ID, RZP_PAYMENT_ID, RZP_SIGNATURE, paymentMethod } =
    req.body;

  const order = await verifyPaymentService(
    RZP_ORDER_ID,
    RZP_PAYMENT_ID,
    RZP_SIGNATURE,
    bookingId,
    paymentMethod
  );

  return resp.status(200).json({
    success: true,
    message: "Payment verified",
    data: order,
  });
});

const webhookHandler = asyncWrapper(async (req, resp) => {
  const signature = req.headers["x-razorpay-signature"];
  const result = await handleWebhookService(req.rawBody, signature, req.body);

  return resp.status(200).json({
    success: true,
    data: result,
  });
});

module.exports = { createOrder, verifyOrder, webhookHandler };