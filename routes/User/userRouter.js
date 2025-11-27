const express = require("express");
const userRouter = express.Router();
const mongoose = require("mongoose");

const { checkRole } = require("../../middleware/roles.middleware.js");
const authenticateUser  = require("../../middleware/authMiddleware.js");


userRouter.use(authenticateUser, checkRole("user")); // Protect entire user route

module.exports = userRouter;
