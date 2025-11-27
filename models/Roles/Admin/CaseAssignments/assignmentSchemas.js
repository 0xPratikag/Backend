const mongoose = require("mongoose");

/** ---------- Assistant slot for a particular context ---------- */
// (Case + Therapy + SubTherapy/Test + Therapist ke under)
const caseAssistantSlotSchema = new mongoose.Schema(
  {
    assistantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assistant",
      required: true,
    },
    assistant_name: { type: String, trim: true }, // optional snapshot

    // 🟢 Date + Time (assistant ke liye bhi)
    date: {
      type: Date,
      required: true, // e.g. "2025-11-20"
    },
    from_time: {
      type: String,
      required: true,
      trim: true, // "10:00"
    },
    to_time: {
      type: String,
      required: true,
      trim: true, // "11:30"
    },

    notes: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { _id: false, timestamps: true }
);

/** ---------- Therapist slot (with multiple assistants) ---------- */
const caseTherapistSlotSchema = new mongoose.Schema(
  {
    therapistId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Therapist",
      required: true,
    },
    therapist_name: { type: String, trim: true }, // optional snapshot

    // 🟢 Date + Time (yehi admin fill karega)
    date: {
      type: Date,
      required: true, // e.g. "2025-11-20"
    },
    from_time: {
      type: String,
      required: true,
      trim: true, // "10:00"
    },
    to_time: {
      type: String,
      required: true,
      trim: true, // "12:00"
    },

    isPrimary: { type: Boolean, default: false }, // optional
    isActive: { type: Boolean, default: true },

    // is therapist ke neeche jo assistants hain
    assistants: {
      type: [caseAssistantSlotSchema],
      default: [],
    },

    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

module.exports = {
  caseAssistantSlotSchema,
  caseTherapistSlotSchema,
};
