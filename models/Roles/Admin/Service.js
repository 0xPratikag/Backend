const mongoose = require('mongoose');

const serviceSchema = new mongoose.Schema({
  adminId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },

  // Display & lookup
  name:     { type: String, required: true, trim: true },
  code:     { type: String, trim: true }, // e.g. "OT-ADV-45", "TEST-IQ"
  type:     { type: String, enum: ['therapy','test','counselling','consultation'], required: true, index: true },
  department: { 
    type: String, 
    enum: ['OT','Physio','Speech','Psychiatry','Counselling','Audiology','General','Other'], 
    default: 'General', 
    index: true 
  },

  // Pricing & defaults (overrideable at billing time)
  default_duration_min: { type: Number, min: 0, default: 45 },
  default_rate:         { type: Number, min: 0, default: 0 },

  // Tax meta
  hsn_code:    { type: String, default: '9993' }, // matches your current invoices
  tax_percent: { type: Number, min: 0, default: 0 },

  // Flags
  active:   { type: Boolean, default: true },
  metadata: { type: mongoose.Schema.Types.Mixed },

}, { timestamps: true });

serviceSchema.index({ adminId: 1, name: 1, type: 1 }, { unique: true });

module.exports = mongoose.model('Service', serviceSchema);
