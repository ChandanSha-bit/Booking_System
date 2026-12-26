const { redisClient } = require("../../config/redis.config");
const AppError = require("../utils/global.error");
const { idempotencyKey: buildIdempotencyKey } = require("../utils/cacheKeys");

const idempotencyCheck = async (req, resp, next) => {
  try {
    const key = req.headers["x-idempotency-key"];
    if (!key) {
      throw new AppError("Idempotency key is required", 400);
    }

    const redisKey = buildIdempotencyKey(key);

    // Atomic check-and-set to prevent race conditions on duplicate requests
    const acquired = await redisClient.set(redisKey, "PROCESSING", {
      NX: true,
      EX: 60 * 10,
    });

    if (!acquired) {
      return resp.status(409).json({
        success: false,
        message: "Duplicate request detected",
      });
    }

    next();
  } catch (err) {
    return next(err);
  }
};

module.exports = idempotencyCheck;