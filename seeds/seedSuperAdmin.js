const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const SuperAdmin = require("../models/SuperAdmin.js/SuperAdmin.js"); // adjust the path if needed

// Replace with your Super Admin details
const superAdminData = {
  name: "Master Admin",
  email: "agarwalpratik5404@gmail.com",
  role: "68b5d3f4287cf523f4893585",
  password: "ss_HYT9@", // Will be hashed before saving
  phone: "9999999999",
};

const seedSuperAdmin = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("✅ Connected to MongoDB");

    // Check if SuperAdmin already exists
    const existingAdmin = await SuperAdmin.findOne({
      email: superAdminData.email,
    });
    if (existingAdmin) {
      console.log("⚠️ SuperAdmin already exists");
      return process.exit(0);
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(superAdminData.password, 10);
    superAdminData.password = hashedPassword;

    // Create the SuperAdmin
    const admin = new SuperAdmin(superAdminData);
    await admin.save();

    console.log("✅ SuperAdmin created successfully");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error seeding SuperAdmin:", error);
    process.exit(1);
  }
};

seedSuperAdmin();
