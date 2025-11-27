// models/Roles/Admin/Case.js
const mongoose = require("mongoose");

/** ---------- SubTherapy snapshot (with timestamps) ---------- */
const caseTherapySubItemSchema = new mongoose.Schema(
  {
    subTherapyId: { type: mongoose.Schema.Types.ObjectId, ref: "SubTherapy", required: true },
    name: { type: String, required: true, trim: true },        // snapshot
    duration_mins: { type: Number, min: 0 },
    price_per_session: { type: Number, min: 0, default: 0 },   // snapshot of catalog price
    price_per_package: { type: Number, min: 0, default: 0 },   // snapshot of catalog price
    default_sessions_per_package: { type: Number, min: 1, default: 1 },
    // what the user ticked for this sub-therapy:
    flags: {
      pricePerSession: { type: Boolean, default: false },
      pricePerPackage: { type: Boolean, default: false },
    },
  },
  { _id: false, timestamps: true } // ⬅️ add createdAt/updatedAt
);

/** ---------- Test snapshot (with timestamps) ---------- */
const caseTherapyTestItemSchema = new mongoose.Schema(
  {
    testId: { type: mongoose.Schema.Types.ObjectId, ref: "TherapyTest", required: true },
    name: { type: String, required: true, trim: true },        // snapshot
    duration_mins: { type: Number, min: 0 },
    price_per_test: { type: Number, min: 0, required: true },  // snapshot of catalog price
  },
  { _id: false, timestamps: true } // ⬅️ add createdAt/updatedAt
);

/** ---------- Therapy entry in plan (with timestamps) ---------- */
const caseTherapyPlanItemSchema = new mongoose.Schema(
  {
    therapyId: { type: mongoose.Schema.Types.ObjectId, ref: "Therapy", required: true },
    therapy_name: { type: String, required: true, trim: true }, // snapshot
    subTherapy: { type: [caseTherapySubItemSchema], default: [] },
    therapyTestsEnabled: { type: Boolean, default: false },
    tests: { type: [caseTherapyTestItemSchema], default: [] },
    snapshot_at: { type: Date, default: Date.now }, // keep if you already rely on it
  },
  { _id: false, timestamps: true } // ⬅️ add createdAt/updatedAt for each therapy block
);

const caseSchema = new mongoose.Schema(
  {
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true },

    // 🔹 Unique Patient ID (P.ID)
    p_id: { type: String, required: true, unique: true, index: true, trim: true },

    // 🔹 Basic Details
    patient_name: { type: String, required: true, trim: true },
    patient_phone: { type: String, required: true, trim: true },
    patient_phone_alt: { type: String, trim: true },

    gender: { type: String, enum: ["Male", "Female", "Other"] },
    dob: { type: Date, required: true },
    joining_date: { type: Date, required: true },

    // 🔹 Address
    address: {
      line1: { type: String, trim: true },
      line2: { type: String, trim: true },
      country: { type: String, trim: true },
      state: { type: String, trim: true },
      city: { type: String, trim: true },
      pincode: { type: String, trim: true },
    },

  
    status: { type: String, enum: ["open", "in-progress", "closed"], default: "open" },
    description: { type: String, trim: true },

    // 🔹 Legacy total (kept for back-compat UIs; compute later in billing)
    total_cost: { type: Number, default: 0 },

    // 🔹 Legacy free-text
    therapies: {
      type: [String],
      default: [],
      set: (arr) => (Array.isArray(arr) ? arr.map((s) => String(s).trim()) : []),
    },
    conditions: {
      type: [String],
      default: [],
      set: (arr) => (Array.isArray(arr) ? arr.map((s) => String(s).trim()) : []),
    },

    // 🔹 Referral (optional)
    referral_type: { type: String, trim: true },
    referral_name: { type: String, trim: true },

    programs: [{ type: String, trim: true }],

    // 🔹 Family (optional)
    other_details: {
      father: { name: { type: String, trim: true }, occupation: { type: String, trim: true } },
      mother: { name: { type: String, trim: true }, occupation: { type: String, trim: true } },
      husband: { name: { type: String, trim: true }, occupation: { type: String, trim: true } },
      spouse: { name: { type: String, trim: true }, occupation: { type: String, trim: true } },
      additional_info: { type: String, trim: true },
    },

    created_by: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },

    /* ---------------- snapshot of selected therapies/subs/tests ---------------- */
    selected_therapies: [{ type: mongoose.Schema.Types.ObjectId, ref: "Therapy" }],
    therapy_plan: { type: [caseTherapyPlanItemSchema], default: [] },
  },
  {
    timestamps: true,             // ⬅️ createdAt/updatedAt on Case
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// indexes
caseSchema.index({ adminId: 1, status: 1, createdAt: -1 });
caseSchema.index({ adminId: 1, selected_therapies: 1 });

module.exports = mongoose.model("Case", caseSchema);
