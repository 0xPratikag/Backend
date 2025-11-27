const mongoose = require("mongoose");
const Role = require(".././Role");

// Mongo URI (env se, warna tumhara diya hua default)
const MONGODB_URI =
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/myClinic";

// Saare possible permissions (same jo Role schema me hai)
const PERMISSIONS = [
  "Admin",
  "Admin List",
  "Create Admin",
  "Admin's Permissions",
  "Admin's Invites",
  "Therapist",
  "Therapist List",
  "Create Therapist",
  "Settings",
  "Logout",
  "Dashboard",
  "Catalog",
  "Therapy Catalog",
  "Cases",
  "Create Case",
  "View Case",
  "Billing",
  "View Bill",
  "Payment",
  "Online",
  "Offline",
  "Transactions",
  "Members",
  "Invite Member",
  "Schedule",
  "Schedule Meeting",
  "Scheduled Session",
  "All Scheduled",
  "Assignments",
  "Manage Assignments",
  "Assignments List",
  "generate_bill",
  "Session",
];

// 👑 superadmin ke permissions (exactly jo tumne diye)
const SUPERADMIN_PERMISSIONS = [
  "Admin",
  "Admin List",
  "Create Admin",
  "Admin's Permissions",
  "Admin's Invites",
  "Therapist",
  "Therapist List",
  "Create Therapist",
  "Settings",
  "Logout",
  "Dashboard",
  "Catalog",
  "Therapy Catalog",
  "Cases",
  "Create Case",
  "View Case",
  "Billing",
  "View Bill",
  "Payment",
  "Online",
  "Offline",
  "Transactions",
  "Members",
  "Invite Member",
  "Schedule",
  "Schedule Meeting",
  "Scheduled Session",
  "All Scheduled",
];

// 🧑‍💼 admin ke permissions
const ADMIN_PERMISSIONS = [
  "Dashboard",
  "Catalog",
  "Therapy Catalog",
  "Cases",
  "Create Case",
  "View Case",
  "Assignments",
  "Manage Assignments",
  "Assignments List",
  "Billing",
  "View Bill",
  "Payment",
  "Online",
  "Offline",
  "generate_bill",
  "Transactions",
  "Members",
  "Invite Member",
  "Schedule",
  "Session",
  "Schedule Meeting",
  "All Scheduled",
  "Logout",
];

// Designations (roles ka name)
const DESIGNATIONS = [
  "principal",
  "teacher",
  "admin",
  "accountant",
  "assistant_therapist",
  "cleaner",
  "clinical_psychologist",
  "gardener",
  "guard",
  "hr",
  "house_keeping",
  "night_guard",
  "occupational_therapist",
  "physiotherapist",
  "project_manager",
  "psychotherapist",
  "sbi",
  "speech_therapist",
  "sports_teacher",
  "supervisor",
  "superadmin",
  "user",
];

async function seedRoles() {
  try {
    console.log("Connecting to MongoDB...");
    await mongoose.connect(MONGODB_URI);
    console.log("✅ Connected:", MONGODB_URI);

    // Purani roles hata do (abhi toh db khaali hai, but safe)
    await Role.deleteMany({});
    console.log("🧹 Cleared existing roles");

    // Har designation ke liye ek role object
    const rolesToInsert = DESIGNATIONS.map((name) => {
      let permissions = [];

      if (name === "superadmin") {
        permissions = SUPERADMIN_PERMISSIONS;
      } else if (name === "admin") {
        permissions = ADMIN_PERMISSIONS;
      } else {
        permissions = []; // baaki sab ke liye empty array
      }

      return { name, permissions };
    });

    const created = await Role.insertMany(rolesToInsert);

    console.log("✅ Inserted roles:");
    created.forEach((role) => {
      console.log(
        `- ${role.name}: ${role.permissions.length} permissions`
      );
    });

    await mongoose.disconnect();
    console.log("🔌 Disconnected from MongoDB");
    process.exit(0);
  } catch (err) {
    console.error("❌ Error seeding roles:", err);
    process.exit(1);
  }
}

seedRoles();
