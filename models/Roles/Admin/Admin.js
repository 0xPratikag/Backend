const mongoose = require('mongoose');

const adminSchema = new mongoose.Schema({
  Branch_name: { type: String, required: true },
  branch_email: { type: String, unique: true, required: true },
  branch_password: { type: String, required: true },
  branch_phone: { type: String },
  
  // Foreign key to Role collection
  role: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Role', 
    required: true 
  },
  superAdminId : { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'SuperAdmin', 
    required: true 
  },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Admin', adminSchema);
