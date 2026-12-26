const express = require("express")
const router = express.Router()

const Show = require("./show.controller")
const authMiddleware = require("../../common/middlewares/auth.middleware")

router.get("/shows" , Show.getShow)

router.post("/shows" , authMiddleware , Show.createShow)

module.exports = router;