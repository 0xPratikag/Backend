const express = require("express");
const therepistRoute = express.Router();
const authenticateUser = require("../../../middleware/authMiddleware");
const Therapist = require("../../../models/Roles/Therapist/Therapist");

const multer = require("multer");
const path = require("path");
const fs = require("fs");
const jwt = require("jsonwebtoken");

// Multer storage setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(__dirname, "../../uploads");
    if (!fs.existsSync(uploadPath)) fs.mkdirSync(uploadPath);
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const therapistId = req.body.therapistId || "unknown";
const ext = path.extname(file.originalname) || ".jpg"; // default to .jpg if missing
cb(null, `${therapistId}-${Date.now()}${ext}`);
  },
});

const upload = multer({ storage });

// ------------------------ ROUTES ------------------------ //

// Example authenticated route
therepistRoute.get("/appointments", authenticateUser, (req, res) => {
  if (req.user.role !== "therapist")
    return res.status(403).json({ message: "Access denied" });

  res.json({ message: `Therapist appointments for ${req.user.id}` });
});

// Upload a photo (adds to array)
therepistRoute.post("/upload-photo", upload.single("photo"), async (req, res) => {
  try {
    const { token } = req.body;

    // Verify JWT token
    const decoded = jwt.verify(token, process.env.EMAIL_SECRET);
    const therapistId = decoded.therapistId;

    const therapist = await Therapist.findById(therapistId);
    if (!therapist) return res.status(400).json({ error: "Invalid token" });

    // Save photo URL in the therapist's photos array
    const photoUrl = `/uploads/${req.file.filename}`;
    if (!therapist.photos) therapist.photos = [];
    therapist.photos.push(photoUrl);

    await therapist.save();

    res.json({ message: "Photo uploaded successfully!" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to upload photo" });
  }
});

// Get all photos of a therapist
// Get all photos of a therapist (full URLs)
therepistRoute.get("/photos/:therapistId", async (req, res) => {
  try {
    const { therapistId } = req.params;

    const therapist = await Therapist.findById(therapistId).select("name photos");
    if (!therapist) return res.status(404).json({ error: "Therapist not found" });

    // Generate full URL for each photo
    const fullPhotos = (therapist.photos || []).map(photoPath => {
      // If photoPath already has http/https, return as is
      if (photoPath.startsWith("http")) return photoPath;

      // Otherwise build full URL
      const protocol = req.protocol;
      const host = req.get("host");
      return `${protocol}://${host}${photoPath}`;
    });

    res.json({ name: therapist.name, photos: fullPhotos });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch photos", err });
  }
});


// Generate upload token for therapist
therepistRoute.post("/generate-upload-token", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: "Email is required" });

    const therapist = await Therapist.findOne({ email });
    if (!therapist) return res.status(404).json({ error: "Therapist not found" });

    // JWT token valid for 24 hours
    const token = jwt.sign(
      { therapistId: therapist._id },
      process.env.EMAIL_SECRET,
      { expiresIn: "24h" }
    );

    const uploadLink = `${process.env.FRONTEND_URL}/therapist/upload-photo?token=${token}`;

    res.status(200).json({
      message: "Upload link generated successfully",
      url: uploadLink,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error, please try again" });
  }
});

module.exports = therepistRoute;
