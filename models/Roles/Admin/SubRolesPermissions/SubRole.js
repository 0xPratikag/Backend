const mongoose = require("mongoose");

const allowedPermissions = [
  "dashboard",
  "cases",
  "create_case",
  "view_case",
  "billing",
  "view_bill",
  "payment",
  "online_payment",
  "offline_payment",
  "transactions",
  "members",
  "invite_member",
  "schedule_meeting",
  "all_scheduled",
  "updateAppointmentStatus",
  "viewPatientHistory",
  "cancelAppointment",
  "giveFeedback",
];

const subroleSchema = new mongoose.Schema({
  name: {
    type: String,
    enum: [
      "clinicalDirector",
      "admin",
      "therapist",
      "specialist",
      "teamLead",
      "frontDesk",
    ],
    unique: true,
  },

  admin_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Admin",
    required: true,
  },

  permissions: [
    {
      type: String,
      enum: allowedPermissions, // ✅ restrict to only these values
    },
  ],
});

module.exports = mongoose.model("SubRole", subroleSchema);
