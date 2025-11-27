// models/Assignments/CaseSubTherapyAssignment.js
const mongoose = require("mongoose");
const {
  caseTherapistSlotSchema,
} = require("./assignmentSchemas");

const caseSubTherapyAssignmentSchema = new mongoose.Schema(
  {
    // kaunsa case
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Case",
      required: true,
      index: true,
    },

    // kaunsi therapy (snapshot + ref)
    therapyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Therapy",
      required: true,
      index: true,
    },
    therapy_name: { type: String, required: true, trim: true }, // snapshot from Therapy

    // kaunsi sub-therapy (snapshot + ref)
    subTherapyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubTherapy",
      required: true,
      index: true,
    },
    subTherapy_name: { type: String, required: true, trim: true }, // snapshot

    // is sub-therapy ke liye saare therapist slots
    therapists: {
      type: [caseTherapistSlotSchema],
      default: [],
    },
  },
  { timestamps: true }
);

// ideally 1 hi document per (case + therapy + subTherapy)
caseSubTherapyAssignmentSchema.index(
  { caseId: 1, therapyId: 1, subTherapyId: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  "CaseSubTherapyAssignment",
  caseSubTherapyAssignmentSchema
);
