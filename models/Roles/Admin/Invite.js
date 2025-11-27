const mongoose = require("mongoose");

const inviteSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true  ,unique: true},
  name: { type: String, trim: true },
  phone: { type: String },
  department: { type: String, trim: true },
  speciality: { type: String, trim: true },
  subroleId: { type: mongoose.Schema.Types.ObjectId, ref: "SubRole" },
  token: { type: String, required: true },
  password: { type: String },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 1000 * 60 * 60 * 24),
  },
  invitedBy: {
    isInvitedByAdmin: { type: Boolean, default: false },
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    inviteeId: { type: mongoose.Schema.Types.ObjectId, ref: "Invite" },
  },
  accepted: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model("Invite", inviteSchema);
