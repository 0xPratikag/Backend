const express = require("express");
const AuthRouter = express.Router();
const bcrypt = require("bcryptjs");
const generateToken = require("../../utils/generateToken");

// Import user models
const Admin = require("../../models/Roles/Admin/Admin");
const Therapist = require("../../models/Roles/Therapist/Therapist");
const SuperAdmin = require("../../models/SuperAdmin.js/SuperAdmin");
const Invite = require("../../models/Roles/Admin/Invite");
const SubRole = require("../../models/Roles/Admin/SubRolesPermissions/SubRole");

const crypto = require("crypto");
const {
  InvitationCongratulation,
} = require("../../utils/Email/InvitationCongratulation");

// ✅ Utility: check if tempPass expired
const isTempPassExpired = (invite) => {
  if (!invite.expiresAt) return true;
  return new Date() > new Date(invite.expiresAt);
};

// ✅ Handle Clinical Director flow
const handleClinicalDirectorLogin = async ({
  email,
  password,
  role,
  subrole,
}) => {
  const invite = await Invite.findOne({ email });
  if (!invite) {
    return { error: "Invite not found" };
  }

  const isMatch = await bcrypt.compare(password.trim(), invite.password);
  if (!isMatch) return { error: "Invalid password" };

  const FetchSubRole = await SubRole.findById(invite.subroleId);
  if (!FetchSubRole) {
    return { error: "Role is not Assigned!!!" };
  }

  const token = generateToken({
    _id: invite._id,
    role,
    subrole: FetchSubRole.name,
  });

  return {
    token,
    user: {
      id: invite._id,
      name: invite.name,
      email: invite.email,
      role,
      subrole,
    },
  };
};

// ✅ Other subRole handlers (just copy structure & tweak)
const handleAdminLogin = async ({ email, role, subRole }) => {
  return { error: "Admin subRole tempPass login not implemented yet" };
};

const handleTherapistLogin = async ({ email, tempPass, role, subRole }) => {
  return { error: "Therapist subRole tempPass login not implemented yet" };
};

const handleSpecialistLogin = async ({ email, tempPass, role, subRole }) => {
  return { error: "Specialist subRole tempPass login not implemented yet" };
};

const handleTeamLeadLogin = async ({ email, tempPass, role, subRole }) => {
  return { error: "TeamLead subRole tempPass login not implemented yet" };
};

const handleFrontDeskLogin = async ({ email, tempPass, role, subRole }) => {
  return { error: "FrontDesk subRole tempPass login not implemented yet" };
};

AuthRouter.post("/login", async (req, res) => {
  const { email, password, role, subrole } = req.body;


  // fsd
  try {
    if (role === "admin") {
      // SubRole based tempPass login
      if (subrole && password) {
        let result;
        switch (subrole) {
          case "clinicalDirector":
            result = await handleClinicalDirectorLogin({
              email,
              password,
              role,
              subrole,
            });

            break;
          case "admin":
            result = await handleAdminLogin({ email, role, subrole });
            break;
          case "therapist":
            result = await handleTherapistLogin({
              email,
              tempPass,
              role,
              subRole,
            });
            break;
          case "specialist":
            result = await handleSpecialistLogin({
              email,
              tempPass,
              role,
              subRole,
            });
            break;
          case "teamLead":
            result = await handleTeamLeadLogin({
              email,
              tempPass,
              role,
              subRole,
            });
            break;
          case "frontDesk":
            result = await handleFrontDeskLogin({
              email,
              tempPass,
              role,
              subRole,
            });
            break;
          default:
            return res.status(400).json({ message: "Invalid subRole" });
        }

        if (result.error) {
          return res.status(400).json({ message: result.error });
        }

        return res.status(200).json(result);
      }

      const user = await Admin.findOne({ branch_email: email });

      console.log(email);

      if (!user) {
        return res.status(401).json({ message: "Admin User not found" });
      }

      const isMatch = await bcrypt.compare(password, user.branch_password);
      if (!isMatch)
        return res.status(401).json({ message: "Invalid password" });

      const token = generateToken({ _id: user._id, role, subrole });

      return res.status(200).json({
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role,
          subrole,
        },
      });
    } else if (role === "therapist") {
      const Fetch_therapist = await Therapist.findOne({ email });
      if (!Fetch_therapist)
        return res.status(404).json({ message: "User not found" });

      const isMatch = await bcrypt.compare(password, Fetch_therapist.password);
      if (!isMatch)
        return res.status(401).json({ message: "Invalid password" });

      const token = generateToken({ _id: Fetch_therapist._id, role });

return res.status(200).json({
  token,
  user: { id: Fetch_therapist._id, name: Fetch_therapist.name, email: Fetch_therapist.email, role },
});


    } else if (role == "superadmin") {
      // if
      const user = await SuperAdmin.findOne({ email });
      console.log(user);
      
      
      if (!user) return res.status(404).json({ message: "User not found" });

      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch)
        return res.status(401).json({ message: "Invalid password" });

      const token = generateToken({ _id: user._id, role });

   return res.status(200).json({
  token,
  user: { id: user._id, name: user.name, email: user.email, role },
});

    }

    res.status(400).json({ message: "Invalid role" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
});

// ✅ Verify invite token
AuthRouter.get("/invites/verify/:token", async (req, res) => {
  try {
    const { token } = req.params;

    // Hash the token (same as stored in DB)
    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

    const invite = await Invite.findOne({ token: hashedToken })
      .populate("subroleId", "name")
      .lean();

    if (!invite) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid invitation token" });
    }

    if (invite.expiresAt < new Date()) {
      return res
        .status(400)
        .json({ success: false, message: "Token has expired" });
    }

    if (invite.accepted) {
      return res
        .status(400)
        .json({ success: false, message: "Invitation already accepted" });
    }

    res.json({
      success: true,
      invite: {
        email: invite.email,
        subrole: invite.subroleId,
        inviteeId: invite.invitedBy,
        invitedByRole: invite.invitedBy?.adminId ? "Admin" : "User",
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Accept invitation
AuthRouter.post("/invites/accept/:token", async (req, res) => {
  try {
    const { token } = req.params;
    const { name, phone, department, speciality } = req.body;

    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

    const invite = await Invite.findOne({ token: hashedToken }).populate(
      "subroleId",
      "name"
    );

    if (!invite) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid invitation token" });
    }

    if (invite.expiresAt < new Date()) {
      return res
        .status(400)
        .json({ success: false, message: "Token has expired" });
    }

    if (invite.accepted) {
      return res
        .status(400)
        .json({ success: false, message: "Invitation already accepted" });
    }

    // 1️⃣ Generate a strong random password
    const rawPassword = crypto.randomBytes(8).toString("hex"); // 16 chars strong password

    // 2️⃣ Hash the password before saving
    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    // 3️⃣ Update invite/user info
    invite.password = hashedPassword;
    invite.name = name;
    invite.phone = phone;
    invite.department = department;
    invite.speciality = speciality;
    invite.accepted = true;
    invite.token = "expired";

    await invite.save();

    const subrole = invite.subroleId.name;

    // 4️⃣ Send beautiful email with credentials
    await InvitationCongratulation(invite.email, rawPassword, name, subrole);

    // 5️⃣ Respond with email & raw password (optional if email is sent)
    res.json({
      success: true,
      message: "Invitation accepted successfully. Credentials sent to email.",
      data: {
        email: invite.email,
        password: rawPassword,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = AuthRouter;
