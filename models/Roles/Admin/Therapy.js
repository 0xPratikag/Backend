const mongoose = require('mongoose');

const therapySchema = new mongoose.Schema({
  adminId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
  name:     { type: String, required: true, trim: true }, // e.g. Occupational Therapy
  description: { type: String, trim: true },
  isActive: { type: Boolean, default: true },
  createdBy:{ type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: true });

therapySchema.index({ adminId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Therapy', therapySchema);
