const mongoose = require("mongoose");
const SubRole = require("../models/Roles/Admin/SubRolesPermissions/SubRole");
require("dotenv").config({ path: __dirname + "/../.env" });

const seedSubRoles = async () => {

  await mongoose.connect(process.env.MONGODB_URI);

  const subroles = [
    {
      name: "admin",
       permissions: [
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
        "Logout",
      ],
    }

  ];

  for (let sub of subroles) {
    await SubRole.updateOne({ name: sub.name }, sub, { upsert: true });
  }

  console.log("✅ SubRoles seeded successfully");
  await mongoose.disconnect();
  process.exit(0);
};

seedSubRoles();
