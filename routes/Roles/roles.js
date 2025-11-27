const express = require('express');
const RoleRouter = express.Router();

const adminRoutes = require("../Roles/Admin/admin");
const therapistRoutes = require("../Roles/Therapist/Therapist");
const authenticateUser  = require("../../middleware/authMiddleware");

const { checkRole } = require("../../middleware/roles.middleware");

    // enum: ['clinicalDirector', 'admin', 'therapist', 'specialist', 'teamLead', 'frontDesk'], 


RoleRouter.use('/admin', authenticateUser, checkRole("admin"), adminRoutes);















RoleRouter.use('/therapist', authenticateUser, checkRole("therapist"), therapistRoutes);

module.exports = RoleRouter; // ✅ This line is required!


