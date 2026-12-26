const express = require("express");
const router = express.Router();

const Auth = require("./auth.controller");
const { authLimit } = require("../../common/middlewares/rateLimit.middleware");

router.post("/signup", authLimit, Auth.signup);
router.post("/login", authLimit, Auth.login);

module.exports = router;
