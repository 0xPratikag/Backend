// getRefreshToken.js
const { google } = require("googleapis");
const express = require("express");
require("dotenv").config();

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = "http://localhost:3000/oauth2callback"; // must match in Google Console

const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI
);

const SCOPES = [
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/calendar.events",
];

const app = express();

// Step 1: Generate URL
const authUrl = oauth2Client.generateAuthUrl({
  access_type: "offline", // important to get refresh token
  scope: SCOPES,
  prompt: "consent", // force showing consent
});


// Step 2: Capture code from redirect
app.get("/oauth2callback", async (req, res) => {
  const code = req.query.code;

  if (!code) return res.send("No code received");

  try {
    const { tokens } = await oauth2Client.getToken(code);
    console.log("✅ Refresh Token:", tokens.refresh_token);

    res.send(
      "Refresh token generated! Check your terminal to copy it and save in .env"
    );
    process.exit(); // exit after success
  } catch (err) {
    console.error(err);
    res.send("Error retrieving token, see console");
  }
});

app.listen(3000, () => console.log("Server running on http://localhost:3000"));
