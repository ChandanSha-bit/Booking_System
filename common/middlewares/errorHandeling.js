require("dotenv").config()
const logger = require("../logger/logger")

const ErrorHandler = (err , req , resp , next) => {
    const statusCode = err.statusCode || 500
    const message = err.message || "Internal Server Error"

    logger.error(`${req.method} ${req.originalUrl} ${statusCode} - ${message}`)

    return resp.status(statusCode).json({
        success : false,
        message : message,
        ...(process.env.NODE_ENV === "development" && {stack : err.stack})
    })
} 

module.exports = ErrorHandler;