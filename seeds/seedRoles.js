const mongoose = require("mongoose");
const Role = require("../models/Role");
require("dotenv").config({ path: __dirname + "/../.env" });

const seedRoles = async () => {
  await mongoose.connect(process.env.MONGODB_URI);

  const roles = [
    {
      name: "superadmin",
      permissions: [
        // From Superadmin Sidebar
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

        // From Admin Sidebar
        "Dashboard",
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
        "All Scheduled",
      ],
    },
    {
      name: "admin",
      permissions: [
        // ✅ Admin Sidebar Permissions Only
        "Dashboard",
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
        "All Scheduled",
        "Logout", // optional: add if admins should see logout in sidebar
      ],
    },
    {
      name: "therapist",
      permissions: [],
    },
    {
      name: "user",
      permissions: [],
    },
  ];

  for (let role of roles) {
    await Role.updateOne({ name: role.name }, role, { upsert: true });
  }

  console.log("✅ Roles seeded successfully");
  mongoose.disconnect();
};

seedRoles();
