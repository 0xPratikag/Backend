const mongoose = require('mongoose');

const therapistSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  phone: { type: String },
  specialization: [{ type: String }],
  branch: { type: String },

  // Foreign key to Role collection
  role: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Role', 
    required: true 
  },

  availableSlots: [{ type: String }], // optional scheduling
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
   photo_url: String,        // optional, can remove
  photos: [String],         // array of uploaded photo URLs
});

module.exports = mongoose.model('Therapist', therapistSchema);
