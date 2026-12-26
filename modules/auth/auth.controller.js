const asyncWrapper = require("../../common/utils/asyncWrapper");
const { signupService, loginService } = require("./auth.service");

exports.signup = asyncWrapper(async (req, resp) => {
  const { name, email, phoneNo, password } = req.body;
  const result = await signupService({ name, email, phoneNo, password });

  return resp.status(201).json({
    success: true,
    message: "User registered successfully",
    data: result,
  });
});

exports.login = asyncWrapper(async (req, resp) => {
  const { email, password } = req.body;
  const result = await loginService({ email, password });

  return resp.status(200).json({
    success: true,
    message: "Login successful",
    data: result,
  });
});
