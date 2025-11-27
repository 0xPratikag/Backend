// utils/checkEmailExists.js

const Admin = require("../models/Roles/Admin/Admin");
const Therapist = require("../models/Roles/Therapist/Therapist");
const SuperAdmin = require("../models/SuperAdmin.js/SuperAdmin");

async function checkEmailExists(email) {
  if (!email) return { exists: false, role: null, user: null };

  // Normalized email
  const normalizedEmail = email.toLowerCase();

  // Check across models
  const models = [
    { model: Admin, role: "admin", field: "branch_email" },
    { model: Therapist, role: "therapist", field: "email" },
    { model: SuperAdmin, role: "superadmin", field: "email" },
  ];

  for (const { model, role, field } of models) {
    const user = await model.findOne({ [field]: normalizedEmail }).lean();
    if (user) {
      return { exists: true, role, user };
    }
  }

  return { exists: false, role: null, user: null };
}

module.exports = checkEmailExists;
