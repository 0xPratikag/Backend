// models/Employee.js
const mongoose = require("mongoose");

const employeeSchema = new mongoose.Schema(
  {
    // e.g. EMP_SUDHA_PANDEY_PRINCIPAL_JAGJIVAN_NAGAR_1001
    EmployeId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      set: (v) => v.toUpperCase(), // jo bhi doge, DB me ALWAYS CAPS save hoga
    },


    name: {
      type: String,
      required: true,
      trim: true,
    },

    location: {
      type: String,
      trim: true,
    },

    // Ye ID attendance machine wali company ko doge
    machineEmpId: {
      type: Number,          // simple number: 1001, 1002, 1003 ...
      unique: true,
      required: true,
    },

    // yaha pe Role collection ka _id jaayega (jisme designation + permissions sab set honge)
    role: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Role",
      // required: true,     // agar har employee ka role mandatory rakhna ho to uncomment karo
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Employee", employeeSchema);
