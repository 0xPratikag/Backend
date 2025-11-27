const mongoose = require("mongoose");

const ScheduledMeeting = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },

    // Organizer can be Invite or Admin
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: "organizerModel",
    },
    organizerModel: {
      type: String,
      required: true,
      enum: ["Invite", "Admin"],
    },

    // Participants can be Admin (single) or Invite(s) (multiple)
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: "Invite",
      },
    ],
    isadminJoined: {
      type: Boolean,
      default: false,
    },

    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    location: { type: String, default: "Online" },
    meetingLink: { type: String, default: "" },

    status: {
      type: String,
      enum: ["scheduled", "ongoing", "completed", "canceled"],
      default: "scheduled",
    },

    reminders: [
      {
        timeBefore: Number,
        sent: { type: Boolean, default: false },
      },
    ],

    isRecurring: { type: Boolean, default: false },
    recurrence: {
      type: String,
      enum: ["daily", "weekly", "monthly", "none"],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ScheduledMeeting", ScheduledMeeting);
