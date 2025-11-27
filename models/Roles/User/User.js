const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true },
  email: { type: String, unique: true },
  phone: { type: String, required: true },
  gender: { type: String, enum: ['Male', 'Female', 'Other'] },
  dob: { type: Date },
  address: { type: String },
  medicalHistory: { type: String },

  // Foreign key to Role collection
  role: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role',
    required: true
  },

  registeredAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('User', userSchema);
