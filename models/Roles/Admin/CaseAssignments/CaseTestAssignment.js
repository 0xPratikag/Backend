// models/Assignments/CaseTestAssignment.js
const mongoose = require("mongoose");
const {
  caseTherapistSlotSchema,
} = require("./assignmentSchemas");

const caseTestAssignmentSchema = new mongoose.Schema(
  {
    // kaunsa case
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Case",
      required: true,
      index: true,
    },

    // kaunsi therapy
    therapyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Therapy",
      required: true,
      index: true,
    },
    therapy_name: { type: String, required: true, trim: true },

    // kaunsa test
    testId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TherapyTest",
      required: true,
      index: true,
    },
    test_name: { type: String, required: true, trim: true },

    // is test ke liye therapists + assistants
    therapists: {
      type: [caseTherapistSlotSchema],
      default: [],
    },
  },
  { timestamps: true }
);

caseTestAssignmentSchema.index(
  { caseId: 1, therapyId: 1, testId: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  "CaseTestAssignment",
  caseTestAssignmentSchema
);
