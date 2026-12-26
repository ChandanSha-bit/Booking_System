require("dotenv").config()
const mongoose = require("mongoose")
const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI

const connectDB = async () => {
    try{
        await mongoose.connect(MONGODB_URI)
        console.log("Database connection established successfully");
    }catch(err){
        console.log("Database connection failed:", err);
        process.exit(1)
    }
}

module.exports = connectDB;