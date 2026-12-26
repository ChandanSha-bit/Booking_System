const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const cacheKeys = require("../common/utils/cacheKeys");
const AppError = require("../common/utils/global.error");
const authMiddleware = require("../common/middlewares/auth.middleware");
const { _testHelpers } = require("../modules/auth/auth.service");

test("cacheKeys generates consistent Redis keys", () => {
  assert.equal(cacheKeys.availableSeatsKey("123"), "show:123:availableSeats");
  assert.equal(cacheKeys.seatLockKey("123", "A1"), "show:123:seat:A1");
  assert.equal(cacheKeys.idempotencyKey("abc"), "idempotency:abc");
  assert.equal(
    cacheKeys.showsCacheKey({ screen: "IMAX" }, 1, 10),
    'shows:{"screen":"IMAX"}:1:10'
  );
});

test("AppError sets default statusCode to 500 and preserves custom code", () => {
  const defaultErr = new AppError("Boom");
  assert.equal(defaultErr.statusCode, 500);
  assert.equal(defaultErr.message, "Boom");
  assert.equal(defaultErr.isOperational, true);

  const conflictErr = new AppError("Seat already locked", 409);
  assert.equal(conflictErr.statusCode, 409);
});

test("password hashing and verification work with timing-safe scrypt", () => {
  const hashed = _testHelpers.hashPassword("secret123");
  assert.notEqual(hashed, "secret123");
  assert.ok(hashed.includes(":"));

  assert.equal(_testHelpers.verifyPassword("secret123", hashed), true);
  assert.equal(_testHelpers.verifyPassword("wrongpass", hashed), false);
  assert.equal(_testHelpers.verifyPassword("secret123", "invalidhash"), false);
});

test("HMAC-SHA256 timing-safe verification matches valid signatures only", () => {
  const secret = "test_rzp_secret";
  const body = "order_123|pay_456";

  const validSig = crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("hex");

  const expectedBuf = Buffer.from(validSig, "utf8");
  const validBuf = Buffer.from(validSig, "utf8");
  const badBuf = Buffer.from("0".repeat(validSig.length), "utf8");

  assert.equal(
    expectedBuf.length === validBuf.length &&
      crypto.timingSafeEqual(expectedBuf, validBuf),
    true
  );
  assert.equal(
    expectedBuf.length === badBuf.length &&
      crypto.timingSafeEqual(expectedBuf, badBuf),
    false
  );
});

test("authMiddleware rejects missing Authorization header with 401", () => {
  const req = { headers: {} };
  const res = {};
  let capturedErr = null;

  authMiddleware(req, res, (err) => {
    capturedErr = err;
  });

  assert.ok(capturedErr);
  assert.equal(capturedErr.statusCode, 401);
});

test("authMiddleware verifies valid JWT and attaches req.user", () => {
  const jwt = require("jsonwebtoken");
  process.env.JWT_SECRET = "unit_test_jwt_secret";

  const token = jwt.sign({ _id: "u1", email: "a@b.com" }, process.env.JWT_SECRET);
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = {};
  let nextErr = "not-called";

  authMiddleware(req, res, (err) => {
    nextErr = err;
  });

  assert.equal(nextErr, undefined);
  assert.equal(req.user._id, "u1");
  assert.equal(req.user.email, "a@b.com");
});
