const express = require("express");
const mongoose = require("mongoose");
const Admin = require("../../models/Roles/Admin/Admin"); // Make sure the path is correct
const { checkRole } = require("../../middleware/roles.middleware");
const authenticateUser = require("../../middleware/authMiddleware");
const bcrypt = require("bcryptjs");
const Role = require("../../models/Role"); // Adjust path if needed
const SuperAdmin = require("../../models/SuperAdmin.js/SuperAdmin"); // Also required for superAdminId populate
const SubRole = require("../../models/Roles/Admin/SubRolesPermissions/SubRole");
const Therapist = require("../../models/Roles/Therapist/Therapist");

const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const checkEmailExists = require("../../utils/checkEmailExists");
const Case = require("../../models/Roles/Admin/Case");
const Billing = require("../../models/Roles/Admin/Billing");
const Transaction = require("../../models/Roles/Admin/Transaction");
const Invoice = require("../../models/Roles/Admin/Invoice");
const ScheduledMeeting = require("../../models/Roles/Admin/ScheduledMeeting");
const Invite = require("../../models/Roles/Admin/Invite");

const multer = require("multer");
const path = require("path");
const Assistant = require("../../models/Roles/Assistant/Assistant");

const superAdminRoutes = express.Router();

// Apply middlewares globally
superAdminRoutes.use(authenticateUser, checkRole("superadmin"));

/**
 * @route   POST /super-admin/admins
 * @desc    Create a new admin
 */

superAdminRoutes.post("/create-admins", async (req, res) => {
  try {
    const { branch_password, branch_email, ...rest } = req.body;


    if (!branch_password) {
      return res.status(400).json({ error: "Password is required" });
    }

    const emailCheck = await checkEmailExists(branch_email);
    if (emailCheck.exists) {
      return res
        .status(400)
        .json({ error: `Email already exists as ${emailCheck.role}` });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(branch_password, salt);

    const admin = new Admin({
      ...rest,
      branch_email,   // ✅ FIXED
      branch_password: hashedPassword,
    });

    const savedAdmin = await admin.save();
    res.status(201).json(savedAdmin);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});


/**
 * @route   GET /super-admin/admins
 * @desc    Get all admins
 */

superAdminRoutes.get("/admins-list", async (req, res) => {
  try {
    const admins = await Admin.find().populate("role").populate("superAdminId");

    res.json(admins);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * @route   GET /super-admin/admins/:id
 * @desc    Get admin by ID
 */
superAdminRoutes.get("/admins/:id", async (req, res) => {
  try {
    const admin = await Admin.findById(req.params.id)
      .populate("role")
      .populate("superAdminId");

    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    res.json(admin);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * @route   PUT /super-admin/admins/:id
 * @desc    Update admin by ID
 */
superAdminRoutes.put("/admins-update/:id", async (req, res) => {
  try {
    const { branch_email, ...rest } = req.body;

    // Fetch current admin
    const admin = await Admin.findById(req.params.id);
    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    // 🔍 If email is being updated, check uniqueness across all roles
    if (branch_email && branch_email.toLowerCase() !== admin.branch_email) {
      const emailCheck = await checkEmailExists(branch_email);
      if (emailCheck.exists) {
        return res.status(400).json({
          error: `Email already exists as ${emailCheck.role}`,
        });
      }
      rest.branch_email = branch_email.toLowerCase();
    }

    // Perform update
    const updatedAdmin = await Admin.findByIdAndUpdate(req.params.id, rest, {
      new: true,
      runValidators: true,
    });

    res.json(updatedAdmin);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * @route   DELETE /super-admin/admins/:id
 * @desc    Delete admin by ID
 */
superAdminRoutes.delete("/admins-delete/:id", async (req, res) => {
  try {
    const deletedAdmin = await Admin.findByIdAndDelete(req.params.id);

    if (!deletedAdmin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    res.json({ message: "Admin deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ✅ 1. Get permissions for 'admin'
superAdminRoutes.get("/admin/getpermissions", async (req, res) => {
  try {
    const adminRole = await Role.findOne({ name: "admin" }).lean();
    if (!adminRole) {
      return res.status(404).json({ message: "Admin role not found" });
    }
    return res.json({
      role: adminRole.name,
      permissions: adminRole.permissions,
    });
  } catch (error) {
    console.error("Error fetching permissions:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ 2. Add a new permission
superAdminRoutes.post("/admin/addpermissions", async (req, res) => {
  try {
    const { permission } = req.body;
    if (!permission) {
      return res.status(400).json({ message: "Permission is required" });
    }

    const adminRole = await Role.findOne({ name: "admin" });
    if (!adminRole) {
      return res.status(404).json({ message: "Admin role not found" });
    }

    if (adminRole.permissions.includes(permission)) {
      return res.status(400).json({ message: "Permission already exists" });
    }

    adminRole.permissions.push(permission);
    await adminRole.save();

    res.json({
      message: "Permission added successfully",
      permissions: adminRole.permissions,
    });
  } catch (error) {
    console.error("Error adding permission:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// ✅ 3. Update a permission
superAdminRoutes.put(
  "/admin/updatepermissions/:oldPermission",
  async (req, res) => {
    try {
      const { oldPermission } = req.params;
      const { newPermission } = req.body;

      if (!newPermission) {
        return res.status(400).json({ message: "New permission is required" });
      }

      const adminRole = await Role.findOne({ name: "admin" });
      if (!adminRole) {
        return res.status(404).json({ message: "Admin role not found" });
      }

      const index = adminRole.permissions.indexOf(oldPermission);
      if (index === -1) {
        return res.status(404).json({ message: "Permission not found" });
      }

      adminRole.permissions[index] = newPermission;
      await adminRole.save();

      res.json({
        message: "Permission updated successfully",
        permissions: adminRole.permissions,
      });
    } catch (error) {
      console.error("Error updating permission:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ✅ 4. Delete a permission
superAdminRoutes.delete(
  "/admin/deletepermissions/:permission",
  async (req, res) => {
    try {
      const { permission } = req.params;

      const adminRole = await Role.findOne({ name: "admin" });
      if (!adminRole) {
        return res.status(404).json({ message: "Admin role not found" });
      }

      adminRole.permissions = adminRole.permissions.filter(
        (perm) => perm !== permission
      );
      await adminRole.save();

      res.json({
        message: "Permission deleted successfully",
        permissions: adminRole.permissions,
      });
    } catch (error) {
      console.error("Error deleting permission:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);

// ************************************************************************** SubRole CRUD **************************************************************

// 📌 Create SubRole
superAdminRoutes.post("/admin/create-subRoles", async (req, res) => {
  try {
    const { admin_id, name, permissions } = req.body;
    const subRole = new SubRole({ admin_id, name, permissions });
    await subRole.save();
    res
      .status(201)
      .json({ message: "SubRole created successfully", data: subRole });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// 📌 Get All SubRoles
superAdminRoutes.get("/admin/getSubRoles", async (req, res) => {
  try {
    const subroles = await SubRole.find()
      .populate({
        path: "admin_id",
        select:
          "Branch_name branch_email branch_phone role superAdminId isActive createdAt",
      })
      .lean()
      .exec();

    const filtered = subroles.filter(ele => ele.name !== "admin");
    res.status(200).json(filtered);
  } catch (err) {
    console.error("Error fetching subroles:", err);
    res.status(500).json({ message: "Server Error" });
  }
});


// 📌 Get Single SubRole by ID
superAdminRoutes.get("/admin/getSubRole/:id", async (req, res) => {
  try {
    const subRole = await SubRole.findById(req.params.id);
    if (!subRole) return res.status(404).json({ message: "SubRole not found" });
    res.status(200).json(subRole);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// 📌 Update SubRole
superAdminRoutes.put("/admin/updateSubRoles/:id", async (req, res) => {
  try {
    const { name, permissions } = req.body;
    const subRole = await SubRole.findByIdAndUpdate(
      req.params.id,
      { name, permissions },
      { new: true, runValidators: true }
    );
    if (!subRole) return res.status(404).json({ message: "SubRole not found" });
    res
      .status(200)
      .json({ message: "SubRole updated successfully", data: subRole });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// 📌 Delete SubRole
superAdminRoutes.delete("/admin/deleteSubRoles/:id", async (req, res) => {
  try {
    const subRole = await SubRole.findByIdAndDelete(req.params.id);
    if (!subRole) return res.status(404).json({ message: "SubRole not found" });
    res.status(200).json({ message: "SubRole deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ***************************************************************************************************************************

// -------------------------
// 1. Get all roles
// -------------------------
superAdminRoutes.get("/getAllRoles", async (req, res) => {
  try {
    const roles = await Role.find();
    res.json(roles);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// -------------------------
// 2. Get a single role by ID
// -------------------------
superAdminRoutes.get("/getRole/:id", async (req, res) => {
  try {
    const role = await Role.findById(req.params.id);
    if (!role) return res.status(404).json({ message: "Role not found" });
    res.json(role);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// -------------------------
// 3. Create a new role
// -------------------------
superAdminRoutes.post("/create-role", async (req, res) => {
  try {
    const { name, permissions } = req.body;
    const role = new Role({ name, permissions });
    await role.save();
    res.status(201).json(role);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// -------------------------
// 4. Update role permissions
// -------------------------
superAdminRoutes.patch("/update-role/:id", async (req, res) => {
  try {
    const { permissions, name } = req.body;

    const role = await Role.findById(req.params.id);
    if (!role) return res.status(404).json({ message: "Role not found" });

    if (name) role.name = name;
    if (permissions) role.permissions = permissions;

    await role.save();
    res.json(role);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// -------------------------
// 5. Delete a role
// -------------------------
superAdminRoutes.delete("/delete-role/:id", async (req, res) => {
  try {
    const role = await Role.findById(req.params.id);
    if (!role) return res.status(404).json({ message: "Role not found" });

    // ✅ Use deleteOne instead of remove
    await Role.deleteOne({ _id: req.params.id });

    // Or simpler: await Role.findByIdAndDelete(req.params.id);

    res.json({ message: "Role deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ****************************************************************************************************************

// GET single admin by ID
superAdminRoutes.get("/admin/get-admin/:id", async (req, res) => {
  try {
    const admin = await Admin.findById(req.params.id)
      .populate("role")
      .populate("superAdminId");
    if (!admin) return res.status(404).json({ message: "Admin not found" });
    res.json(admin);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// PATCH update admin

superAdminRoutes.patch("/admin/update-admin/:id", async (req, res) => {
  const {
    Branch_name,
    branch_email,
    branch_phone,
    role,
    isActive,
    branch_password,
  } = req.body;
  try {
    const admin = await Admin.findById(req.params.id);
    if (!admin) return res.status(404).json({ message: "Admin not found" });

    // Update fields
    if (Branch_name) admin.Branch_name = Branch_name;
    if (branch_email) admin.branch_email = branch_email;
    if (branch_phone !== undefined) admin.branch_phone = branch_phone;
    if (role) admin.role = role;
    if (isActive !== undefined) admin.isActive = isActive;

    // Only update password if provided
    if (branch_password && branch_password.trim() !== "") {
      const salt = await bcrypt.genSalt(10);
      admin.branch_password = await bcrypt.hash(branch_password, salt);
    }

    await admin.save();
    res.json({ message: "Admin updated successfully", admin });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// ************************************************* Super Admin -> Therepist work ******************************************************

// superAdminRoutes.post("/create-therapist", async (req, res) => {
//   try {
//     const { branch_password, name, email, phone, specialization, branch } =
//       req.body;

//     // 1. Check required fields
//     if (
//       !branch_password ||
//       !name ||
//       !email ||
//       !phone ||
//       !specialization ||
//       !branch
//     ) {
//       return res.status(400).json({ error: "All fields are required" });
//     }

//     // 2. Validate email
//     const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
//     if (!emailRegex.test(email)) {
//       return res.status(400).json({ error: "Invalid email format" });
//     }

//     // 3. Validate phone (10 digits for India)
//     const phoneRegex = /^[0-9]{10}$/;
//     if (!phoneRegex.test(phone)) {
//       return res.status(400).json({ error: "Invalid phone number" });
//     }

//     // 4. Validate password
//     if (branch_password.length < 6) {
//       return res
//         .status(400)
//         .json({ error: "Password must be at least 6 characters long" });
//     }

//     // 5. Ensure specialization is array
//     if (!Array.isArray(specialization) || specialization.length === 0) {
//       return res
//         .status(400)
//         .json({ error: "At least one specialization is required" });
//     }

//     // 6. Check if email already exists
//     const existingTherapist = await Therapist.findOne({ email });
//     if (existingTherapist) {
//       return res.status(400).json({ error: "Email already registered" });
//     }

//     // 7. Check if phone already exists (optional but recommended)
//     const existingPhone = await Therapist.findOne({ phone });
//     if (existingPhone) {
//       return res.status(400).json({ error: "Phone number already registered" });
//     }

//     // 8. Hash the password
//     const salt = await bcrypt.genSalt(10);
//     const hashedPassword = await bcrypt.hash(branch_password, salt);

//     // 9. Find therapist role
//     const existingRoles = await Role.findOne({ name: "therapist" });
//     if (!existingRoles) {
//       return res.status(400).json({ error: "Role not exists in Schema" });
//     }

//     // 10. Create therapist document
//     const therapist = new Therapist({
//       name,
//       email,
//       password: hashedPassword,
//       phone,
//       specialization,
//       branch,
//       role: existingRoles._id,
//     });

//     // 11. Save to DB
//     await therapist.save();

//     res.status(201).json({
//       message: "Therapist created successfully",
//       therapist,
//     });
//   } catch (error) {
//     console.error(error);
//     res.status(500).json({ error: "Server error, please try again" });
//   }
// });

// ------------------ Create Therapist -----------------
superAdminRoutes.post("/create-therapist", async (req, res) => {
  try {
    const { branch_password, name, email, phone, specialization, branch } =
      req.body;

    // ---- Basic validation you already have / can keep here ----
    if (
      !branch_password ||
      !name ||
      !email ||
      !phone ||
      !specialization ||
      !branch
    ) {
      return res.status(400).json({ error: "All fields are required" });
    }

    // ✅ Cross-role EMAIL uniqueness check (Admin/Therapist/SuperAdmin)
    const emailCheck = await checkEmailExists(email);
    if (emailCheck.exists) {
      return res
        .status(400)
        .json({ error: `Email already exists as ${emailCheck.role}` });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(branch_password, salt);

    // Find therapist role
    const existingRoles = await Role.findOne({ name: "therapist" });
    if (!existingRoles) {
      return res.status(400).json({ error: "Therapist role not found" });
    }

    // Create therapist document (normalize email)
    const therapist = new Therapist({
      name,
      email: String(email).toLowerCase(),
      password: hashedPassword,
      phone,
      specialization,
      branch,
      role: existingRoles._id,
    });

    await therapist.save();

    // -------------------- Send Email -------------------
    const token = jwt.sign(
      { therapistId: therapist._id },
      process.env.EMAIL_SECRET,
      { expiresIn: "24h" }
    );

    const uploadLink = `${process.env.FRONTEND_URL}/therapist/upload-photo?token=${token}`;

        res.status(201).json({
      message: "Therapist created successfully. Email sent for photo upload.",
      therapist,
    });

    const transporter = nodemailer.createTransport({
      service: "Gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: therapist.email, // already normalized
      subject: "Upload Your Profile Photo",
      html: `
        <p>Hello ${name},</p>
        <p>Please click the link below to upload your clear photo for attendance authentication:</p>
        <a href="${uploadLink}" target="_blank" rel="noreferrer">Upload Photo</a>
        <p>This link will expire in 24 hours.</p>
      `,
    });

  } catch (error) {
    console.error(error);
    // Optional: handle dup key if you also add unique indexes per collection
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ error: "Duplicate value for a unique field" });
    }
    res.status(500).json({ error: "Server error, please try again" });
  }
});

// ================== READ (Get All Therapists) ==================
superAdminRoutes.get("/therapists", async (req, res) => {
  try {
    const therapists = await Therapist.find()
      .populate("role")
      .sort({ createdAt: -1 });
    res.status(200).json(therapists);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// ================== READ (Get Single Therapist) ==================
superAdminRoutes.get("/therapist/:id", async (req, res) => {
  try {
    const therapist = await Therapist.findById(req.params.id).populate("role");
    if (!therapist)
      return res.status(404).json({ error: "Therapist not found" });
    res.status(200).json(therapist);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// ================== UPDATE Therapist ==================
superAdminRoutes.put("/update-therapist/:id", async (req, res) => {
  try {
    const { name, email, phone, specialization, branch, branch_password } =
      req.body;

    const therapist = await Therapist.findById(req.params.id);
    if (!therapist) {
      return res.status(404).json({ error: "Therapist not found" });
    }

    // ✅ Cross-role Email uniqueness check
    if (email && email.toLowerCase() !== therapist.email) {
      const emailCheck = await checkEmailExists(email);
      if (emailCheck.exists) {
        return res
          .status(400)
          .json({ error: `Email already exists as ${emailCheck.role}` });
      }
      therapist.email = email.toLowerCase();
    }

    // 🔧 Optional: Cross-role phone uniqueness check (if you add a checkPhoneExists utility)
    if (phone && phone !== therapist.phone) {
      const existingPhone = await Therapist.findOne({ phone });
      if (existingPhone) {
        return res.status(400).json({ error: "Phone already registered" });
      }
      therapist.phone = phone;
    }

    // Update fields
    if (name) therapist.name = name;
    if (specialization) therapist.specialization = specialization;
    if (branch) therapist.branch = branch;

    // Update password if provided
    if (branch_password) {
      if (branch_password.length < 6) {
        return res
          .status(400)
          .json({ error: "Password must be at least 6 characters long" });
      }
      const salt = await bcrypt.genSalt(10);
      therapist.password = await bcrypt.hash(branch_password, salt);
    }

    await therapist.save();

    res.status(200).json({
      message: "Therapist updated successfully",
      therapist,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// ================== DELETE Therapist ==================
superAdminRoutes.delete("/delete-therapist/:id", async (req, res) => {
  try {
    const therapist = await Therapist.findByIdAndDelete(req.params.id);
    if (!therapist)
      return res.status(404).json({ error: "Therapist not found" });

    res.status(200).json({ message: "Therapist deleted successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// GET /super-admin/admins/:id/full
superAdminRoutes.get("/admins/:id/full", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid admin ID" });
    }

    // 1) Load the core admin document (exclude password), populate role & super admin
    const admin = await Admin.findById(id)
      .select("-branch_password -password")
      .populate("role")
      .populate("superAdminId")
      .lean();

    if (!admin) {
      return res.status(404).json({ error: "Admin not found" });
    }

    // 2) Parallel fetch all related resources
    const [
      subroles,
      invitesSent,
      cases,
      billingsRaw,
      transactionsRaw,
      invoices,
      meetings,
    ] = await Promise.all([
      // Sub-roles created under this admin
      SubRole.find({ admin_id: id })
        .populate({
          path: "admin_id",
          select:
            "Branch_name branch_email branch_phone role superAdminId isActive createdAt",
        })
        .lean(),

      // Invites where this admin is the inviter
      Invite.find({ "invitedBy.adminId": id })
        .populate("subroleId", "name")
        .lean(),

      // Cases owned by this admin
      Case.find({ adminId: id }).lean(),

      // Billings under this admin
      Billing.find({ adminId: id }).populate("caseId").lean(),

      // Transactions performed under this admin
      Transaction.find({ adminId: id }).lean(),

      // Invoices generated under this admin
      Invoice.find({ adminId: id })
        .populate("caseId")
        .populate("transactionId")
        .lean(),

      // Meetings organized by this admin
      ScheduledMeeting.find({ organizer: id })
        .populate({ path: "organizer", select: "branch_email Branch_name" })
        .populate({ path: "participants", select: "name email" })
        .lean(),
    ]);

    // 3) Normalize billing totals (handles both total_amount and totalAmount)
    const billings = billingsRaw.map((b) => ({
      ...b,
      _computedTotal:
        (typeof b.total_amount === "number" ? b.total_amount : 0) +
        (typeof b.totalAmount === "number" ? b.totalAmount : 0),
    }));

    // 4) Compute rollups
    const totalBilled = billings.reduce((sum, b) => sum + b._computedTotal, 0);

    const successfulTxns = transactionsRaw.filter(
      (t) => t.status === "success"
    );
    const totalPaid = successfulTxns.reduce(
      (sum, t) => sum + (typeof t.amount === "number" ? t.amount : 0),
      0
    );

    const outstanding = Math.max(totalBilled - totalPaid, 0);

    const stats = {
      counts: {
        subroles: subroles.length,
        invites: invitesSent.length,
        cases: cases.length,
        billings: billings.length,
        transactions: transactionsRaw.length,
        invoices: invoices.length,
        meetings: meetings.length,
      },
      money: {
        totalBilled,
        totalPaid,
        outstanding,
      },
    };

    // 5) Respond
    return res.status(200).json({
      admin,
      stats,
      related: {
        subroles,
        invites: invitesSent,
        cases,
        billings,
        transactions: transactionsRaw,
        invoices,
        meetings,
      },
    });
  } catch (err) {
    console.error("Error fetching admin full details:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /super-admin/admins/:id/summary
superAdminRoutes.get("/admins/:id/summary", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid admin ID" });
    }

    const admin = await Admin.findById(id)
      .select("Branch_name branch_email branch_phone role isActive createdAt")
      .populate("role", "name")
      .lean();

    if (!admin) {
      return res.status(404).json({ error: "Admin not found" });
    }

    const [cases, billingsRaw, transactionsRaw] = await Promise.all([
      Case.find({ adminId: id }).select("_id").lean(),
      Billing.find({ adminId: id }).lean(),
      Transaction.find({ adminId: id }).lean(),
    ]);

    const billings = billingsRaw.map((b) => ({
      _total:
        (typeof b.total_amount === "number" ? b.total_amount : 0) +
        (typeof b.totalAmount === "number" ? b.totalAmount : 0),
    }));
    const totalBilled = billings.reduce((s, b) => s + b._total, 0);
    const totalPaid = transactionsRaw
      .filter((t) => t.status === "success")
      .reduce((s, t) => s + (typeof t.amount === "number" ? t.amount : 0), 0);

    return res.status(200).json({
      admin,
      counts: {
        cases: cases.length,
        billings: billingsRaw.length,
        transactions: transactionsRaw.length,
      },
      money: {
        totalBilled,
        totalPaid,
        outstanding: Math.max(totalBilled - totalPaid, 0),
      },
    });
  } catch (err) {
    console.error("Error fetching admin summary:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// ************************ settings *************************************

// Setup multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/"); // make sure "uploads" folder exists
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname));
  },
});
const upload = multer({ storage });

const API_BASE = `${process.env.API_BASE_URL}`;

/**
 * @route GET /superadmin/settings
 * @desc  Fetch logged-in SuperAdmin settings
 */
superAdminRoutes.get("/settings", async (req, res) => {
  try {
    const superAdmin = await SuperAdmin.findById(req.user.id).select(
      "name email siteTitle adminLogo therapistLogo"
    );
    if (!superAdmin) {
      return res.status(404).json({ message: "SuperAdmin not found" });
    }

    res.json({
      ...superAdmin.toObject(),
      adminLogo: superAdmin.adminLogo
        ? `${API_BASE}${superAdmin.adminLogo}`
        : null,
      therapistLogo: superAdmin.therapistLogo
        ? `${API_BASE}${superAdmin.therapistLogo}`
        : null,
    });
  } catch (error) {
    console.error("Error fetching settings:", error);
    res.status(500).json({ message: "Server error" });
  }
});

superAdminRoutes.post(
  "/update-settings",
  upload.fields([
    { name: "adminLogo", maxCount: 1 },
    { name: "therapistLogo", maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const { name, email, siteTitle } = req.body;
      const updates = { name, email, siteTitle };

      if (req.files?.adminLogo) {
        updates.adminLogo = `/uploads/${req.files.adminLogo[0].filename}`;
      }
      if (req.files?.therapistLogo) {
        updates.therapistLogo = `/uploads/${req.files.therapistLogo[0].filename}`;
      }

      const updatedSuperAdmin = await SuperAdmin.findByIdAndUpdate(
        req.user.id,
        updates,
        { new: true }
      ).select("name email siteTitle adminLogo therapistLogo");

      res.json({
        ...updatedSuperAdmin.toObject(),
        adminLogo: updatedSuperAdmin.adminLogo
          ? `${API_BASE}${updatedSuperAdmin.adminLogo}`
          : null,
        therapistLogo: updatedSuperAdmin.therapistLogo
          ? `${API_BASE}${updatedSuperAdmin.therapistLogo}`
          : null,
      });
    } catch (error) {
      console.error("Error updating settings:", error);
      res.status(500).json({ message: "Server error" });
    }
  }
);


/**
 * @route POST /superadmin/change-password
 * @desc  Change password
 */
superAdminRoutes.post("/change-password", async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;

    const superAdmin = await SuperAdmin.findById(req.user.id);
    if (!superAdmin) {
      return res.status(404).json({ message: "SuperAdmin not found" });
    }

    const isMatch = await bcrypt.compare(oldPassword, superAdmin.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid current password" });
    }

    const salt = await bcrypt.genSalt(10);
    superAdmin.password = await bcrypt.hash(newPassword, salt);
    await superAdmin.save();

    res.json({ message: "Password updated successfully" });
  } catch (error) {
    console.error("Error changing password:", error);
    res.status(500).json({ message: "Server error" });
  }
});









// ****************8 Assistant ***********************





// ------------------ Create Therapist -----------------
superAdminRoutes.post("/create-assistant", async (req, res) => {
  try {
    const { branch_password, name, email, phone, branch } =
      req.body;

    // ---- Basic validation you already have / can keep here ----
    if (
      !branch_password ||
      !name ||
      !email ||
      !phone ||
    
      !branch
    ) {
      return res.status(400).json({ error: "All fields are required" });
    }

    // ✅ Cross-role EMAIL uniqueness check (Admin/Therapist/SuperAdmin)
    const emailCheck = await checkEmailExists(email);
    if (emailCheck.exists) {
      return res
        .status(400)
        .json({ error: `Email already exists as ${emailCheck.role}` });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(branch_password, salt);

    // Find therapist role
    const existingRoles = await Role.findOne({ name: "assistant" });
    if (!existingRoles) {
      return res.status(400).json({ error: "assistant role not found" });
    }

    // Create therapist document (normalize email)
    const assistant = new Assistant({
      name,
      email: String(email).toLowerCase(),
      password: hashedPassword,
      phone,
      branch,
      role: existingRoles._id,
    });

    await assistant.save();

    // -------------------- Send Email -------------------
    const token = jwt.sign(
      { therapistId: assistant._id },
      process.env.EMAIL_SECRET,
      { expiresIn: "24h" }
    );

    const uploadLink = `${process.env.FRONTEND_URL}/therapist/upload-photo?token=${token}`;


        res.status(201).json({
      message: "Assistant created successfully. Email sent for photo upload.",
      assistant,
    });



    const transporter = nodemailer.createTransport({
      service: "Gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: assistant.email, // already normalized
      subject: "Upload Your Profile Photo",
      html: `
        <p>Hello ${name},</p>
        <p>Please click the link below to upload your clear photo for attendance authentication:</p>
        <a href="${uploadLink}" target="_blank" rel="noreferrer">Upload Photo</a>
        <p>This link will expire in 24 hours.</p>
      `,
    });











  } catch (error) {
    console.error(error);
    // Optional: handle dup key if you also add unique indexes per collection
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ error: "Duplicate value for a unique field" });
    }
    res.status(500).json({ error: "Server error, please try again" });
  }
});

// ================== READ (Get All Therapists) ==================
superAdminRoutes.get("/assistants", async (req, res) => {
  try {
    const assistant = await Assistant.find()
      .populate("role")
      .sort({ createdAt: -1 });
    res.status(200).json(assistant);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// ================== READ (Get Single Therapist) ==================
superAdminRoutes.get("/assistant/:id", async (req, res) => {
  try {
    const assistant = await Assistant.findById(req.params.id).populate("role");
    if (!assistant)
      return res.status(404).json({ error: "assistant not found" });
    res.status(200).json(assistant);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// ================== UPDATE Therapist ==================
superAdminRoutes.put("/update-assistant/:id", async (req, res) => {
  try {
    const { name, email, phone, branch, branch_password } =
      req.body;

    const assistant = await Assistant.findById(req.params.id);
    if (!assistant) {
      return res.status(404).json({ error: "assistant not found" });
    }

    // ✅ Cross-role Email uniqueness check
    if (email && email.toLowerCase() !== assistant.email) {
      const emailCheck = await checkEmailExists(email);
      if (emailCheck.exists) {
        return res
          .status(400)
          .json({ error: `Email already exists as ${emailCheck.role}` });
      }
      assistant.email = email.toLowerCase();
    }

    // 🔧 Optional: Cross-role phone uniqueness check (if you add a checkPhoneExists utility)
    if (phone && phone !== assistant.phone) {
      const existingPhone = await Assistant.findOne({ phone });
      if (existingPhone) {
        return res.status(400).json({ error: "Phone already registered" });
      }
      assistant.phone = phone;
    }

    // Update fields
    if (name) assistant.name = name;
    if (branch) assistant.branch = branch;

    // Update password if provided
    if (branch_password) {
      if (branch_password.length < 6) {
        return res
          .status(400)
          .json({ error: "Password must be at least 6 characters long" });
      }
      const salt = await bcrypt.genSalt(10);
      assistant.password = await bcrypt.hash(branch_password, salt);
    }

    await assistant.save();

    res.status(200).json({
      message: "assistant updated successfully",
      assistant,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// ================== DELETE assistant ==================
superAdminRoutes.delete("/delete-assistant/:id", async (req, res) => {
  try {
    const assistant = await Assistant.findByIdAndDelete(req.params.id);
    if (!assistant)
      return res.status(404).json({ error: "assistant not found" });

    res.status(200).json({ message: "assistant deleted successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});



module.exports = superAdminRoutes;
