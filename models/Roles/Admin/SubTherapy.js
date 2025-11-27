const mongoose = require('mongoose');

const subTherapySchema = new mongoose.Schema({
  adminId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
  therapyId:{ type: mongoose.Schema.Types.ObjectId, ref: 'Therapy', required: true, index: true },
  name:     { type: String, required: true, trim: true },    // e.g. Daily service, Advanced physio therapy, Sensory profile (if you prefer tests below, keep tests there)
  duration_mins: { type: Number, min: 1 },                    // e.g. 45, 60, 15+45 => store 60 or store 45 and use notes
  price_per_session: { type: Number, min: 0, default: 0 },
  price_per_package: { type: Number, min: 0, default: 0 },    // for package pricing
  default_sessions_per_package: { type: Number, min: 1, default: 1 },
  notes: { type: String, trim: true },                        // e.g. cupping/needling/taping
  isActive: { type: Boolean, default: true },
  createdBy:{ type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: true });

subTherapySchema.index({ adminId: 1, therapyId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('SubTherapy', subTherapySchema);
