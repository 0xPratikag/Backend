const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
require("dotenv").config();
const path = require("path");
const app = express();



const whitelist = new Set([
  "https://admin.indiatherapycentre.com",
  "https://therapist.indiatherapycentre.com",
  "https://superadmin.indiatherapycentre.com",
  "http://localhost:5173"
  // same-origin page https://indiatherapycentre.com/store doesn't need CORS
]);

const corsOptionsDelegate = (req, cb) => {
  const origin = req.header("Origin");
  // allow if Origin matches one of the whitelisted subdomains
  const isAllowed = origin && whitelist.has(origin);
  cb(null, {
    origin: isAllowed ? origin : false, // echo allowed origin or disable
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true, // set to true ONLY if you use cookies/sessions
    maxAge: 86400, // cache preflight for 1 day
  });
};
app.use(cors(corsOptionsDelegate));
// Explicitly handle preflight for all routes
app.options("*", cors(corsOptionsDelegate));

app.use(express.json());
// app.use(cors({
//   origin: [
//     "http://localhost:5173",
//     "https://indiatherapycentre.com",
//     "https://www.indiatherapycentre.com"
//   ],
//   methods: ["GET","POST","PUT","DELETE"],
//   credentials: true
// }));

app.use("/api/uploads", express.static(path.join(__dirname, "uploads")));

const AuthRouter = require("./routes/Auth/auth");
const userRouter = require("./routes/User/userRouter");
const RoleRouter = require("./routes/Roles/roles");
const superAdminRoutes = require("./routes/SuperAdmin/superAdmin");

const authenticateUser = require("./middleware/authMiddleware");
const { checkRole } = require("./middleware/roles.middleware");
const oauth2Client = require("./utils/googleAuth");

// ---- Simple health checks (no auth) ----
app.get("/api/dummycheck", (req, res) => {
  res.status(200).json({
    ok: true,
    route: "/api/dummycheck",
    time: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime()),
    node: process.version,
  });
});

// (optional second one not under /api, useful for ELB probes)
app.get("/healthz", (req, res) => {
  res.status(200).json({ ok: true, route: "/healthz" });
});

app.use("/api", AuthRouter); //user login or singup or forgot
app.use("/api/user", authenticateUser, checkRole("user"), userRouter); // Only users
app.use(
  "/api/superadmin",
  authenticateUser,
  checkRole("superadmin"),
  superAdminRoutes
); // Only superadmins
app.use("/api/roles", RoleRouter);



// Step 2: Handle callback from Google
app.get("/oauth2callback", async (req, res) => {
  const code = req.query.code;

  if (!code) {
    return res.status(400).send("No code provided");
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);

    // You can save tokens.refresh_token in your .env or database
    res.send(
      `Refresh token generated! Copy this and save in .env: ${tokens.refresh_token}`
    );
  } catch (err) {
    console.error(err);
    res.status(500).send("Error retrieving access token");
  }
});

// console.log("👉 rolesRoutes is:", rolesRoutes);
// ✅ Connect to MongoDB Atlas using environment variable
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("✅ MongoDB Atlas connected");
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`🚀 Server running at http://0.0.0.0:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err);
  });

// console.log("OAuth2 Client:", app.use);

// myDummycode = abhishek kumar
