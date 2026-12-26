require("dotenv").config();

const express = require("express");
const swaggerUi = require("swagger-ui-express");
const swaggerSpec = require("./config/swagger.config");

const connectDB = require("./config/db.config");
const { connectRedis } = require("./config/redis.config");
const { publicLimit } = require("./common/middlewares/rateLimit.middleware");
const morganMiddleware = require("./common/middlewares/requestLogger.middleware");
const ErrorHandler = require("./common/middlewares/errorHandeling");

const authRoutes = require("./modules/auth/auth.routes");
const showRoutes = require("./modules/show/show.routes");
const seatRoutes = require("./modules/seat/seat.routes");
const bookingRoutes = require("./modules/booking/booking.route");
const paymentRoutes = require("./modules/payments/payments.routes");

const app = express();

app.set("trust proxy", 1);

// Capture raw body buffer so Razorpay webhook HMAC verification matches exact bytes
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.use(morganMiddleware);

app.use(publicLimit);

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.get("/health", (req, resp) => {
  resp.status(200).json({
    success: true,
    message: "Server is healthy",
  });
});

// Feature routes
app.use("/api/auth", authRoutes);
app.use("/api", showRoutes);
app.use("/api/seats", seatRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/payments", paymentRoutes);

// Global error handler (must be mounted after all routes)
app.use(ErrorHandler);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();
    await connectRedis();

    if (process.env.ENABLE_EMBEDDED_WORKER !== "false") {
      require("./workers/booking.worker");
    }

    app.listen(PORT, () => {
      console.log(`Server is running on ${PORT}`);
    });
  } catch (err) {
    console.log("Server startup failed:", err);
    process.exit(1);
  }
};

startServer();
