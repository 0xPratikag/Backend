// models/Attendance.js
const mongoose = require("mongoose");

const attendanceSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    machineEmpId: {
      type: Number,
      required: true,
    },

    date: {
      type: Date,
      required: true,
    },

    firstIn: Date,
    lastOut: Date,
    totalMinutes: Number,

    // optional: raw logs from machine
    logs: [
      {
        time: Date,
        type: {
          type: String,
          enum: ["in", "out"],
        },
        deviceId: String,
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Attendance", attendanceSchema);
