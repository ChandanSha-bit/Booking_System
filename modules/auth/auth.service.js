const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("./auth.model");
const AppError = require("../../common/utils/global.error");

const hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
};

const verifyPassword = (password, storedHash) => {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
};

const signToken = (user) => {
  return jwt.sign(
    { _id: user._id.toString(), email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
};

exports.signupService = async ({ name, email, phoneNo, password }) => {
  if (!name || !email || !phoneNo || !password) {
    throw new AppError("All fields are required", 400);
  }

  if (password.length < 6) {
    throw new AppError("Password must be at least 6 characters", 400);
  }

  const normalizedEmail = email.toLowerCase().trim();
  const existingUser = await User.findOne({
    $or: [{ email: normalizedEmail }, { phoneNo }],
  });

  if (existingUser) {
    throw new AppError("User with this email or phone already exists", 409);
  }

  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    phoneNo: String(phoneNo).trim(),
    password: hashPassword(password),
  });

  const token = signToken(user);

  return {
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      phoneNo: user.phoneNo,
    },
  };
};

exports.loginService = async ({ email, password }) => {
  if (!email || !password) {
    throw new AppError("Email and password are required", 400);
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user || !verifyPassword(password, user.password)) {
    throw new AppError("Invalid email or password", 401);
  }

  const token = signToken(user);

  return {
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      phoneNo: user.phoneNo,
    },
  };
};

exports._testHelpers = { hashPassword, verifyPassword };
