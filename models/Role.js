const mongoose = require("mongoose");

// Define all possible permissions
const PERMISSIONS = [
  "Admin",
  "Admin List",
  "Create Admin",
  "Admin's Permissions",
  "Admin's Invites",
  "Therapist",
  "Therapist List",
  "Create Therapist",
  "Settings",
  "Logout",
  "Dashboard",
  "Catalog",
  "Therapy Catalog",
  "Cases",
  "Create Case",
  "View Case",
  "Billing",
  "View Bill",
  "Payment",
  "Online",
  "Offline",
  "Transactions",
  "Members",
  "Invite Member",
  "Schedule",
  "Schedule Meeting",
  "Scheduled Session",
  "All Scheduled",
  "Assignments",
  "Manage Assignments",
  "Assignments List",
  "generate_bill",
  "Session",
];

// Define all possible permissions
const Designation = [
  "principal",
  "teacher",
  "admin",
  "accountant",
  "assistant_therapist", // Assit Therapist
  "cleaner", // Cleaner / cleaner
  "clinical_psychologist",
  "gardener", // Gardner
  "guard",
  "hr",
  "house_keeping",
  "night_guard",
  "occupational_therapist",
  "physiotherapist",
  "project_manager",
  "psychotherapist", // Psyotherapist
  "sbi",
  "speech_therapist",
  "sports_teacher",
  "supervisor",
  "superadmin",
  "user",

];

// "superadmin", "admin", "therapist", "user" , "assistant"

const roleSchema = new mongoose.Schema({
  name: {
    type: String,
    enum: Designation,
    unique: true,
  },
  permissions: [
    {
      type: String,
      enum: PERMISSIONS,
    },
  ],
});

module.exports = mongoose.model("Role", roleSchema);
