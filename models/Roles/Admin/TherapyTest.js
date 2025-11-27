const mongoose = require('mongoose');

const therapyTestSchema = new mongoose.Schema({
  adminId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
  therapyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapy', required: true, index: true },
  name:      { type: String, required: true, trim: true },  // e.g. Sensory profile, PTA (audiometry), I.Q test, CARS
  duration_mins: { type: Number, min: 1 },                  // e.g. 60
  price_per_test: { type: Number, min: 0, required: true }, // e.g. 1500, 1100, 1000, 600
  isActive: { type: Boolean, default: true },
  createdBy:{ type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: true });

therapyTestSchema.index({ adminId: 1, therapyId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('TherapyTest', therapyTestSchema);
