const mongoose = require('mongoose');

const superAdminSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  phone: { type: String },

  // Foreign key to Role collection
  role: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role',
    required: true
  },

    siteTitle: { type: String, default: "" },
  adminLogo: { type: String, default: "" },
  therapistLogo: { type: String, default: "" },

  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('SuperAdmin', superAdminSchema);
