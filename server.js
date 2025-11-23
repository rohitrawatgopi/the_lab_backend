const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
require("dotenv").config();
const fetch = require("node-fetch");
const { GoogleAuth } = require("google-auth-library");

// 🔹 Service account JSON from environment variable
const serviceAccount = JSON.parse(process.env.FCM_SERVICE_ACCOUNT);

// Existing Routes
const authRoutes = require("./src/routes/auth");
const eventRoutes = require("./src/routes/events");
const bookingRoutes = require("./src/routes/bookings");
const loggingMiddleware = require("./src/middleware/logging");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(loggingMiddleware);

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/bookings", bookingRoutes);

// 🔹 Health check
app.get("/api/health", (req, res) => {
  res.json({
    message: "EventEase API is running!",
    timestamp: new Date().toISOString(),
  });
});

// 🔹 FCM Notification Setup
const PROJECT_ID = "air-drop-clothing";
const TOPIC = "all_users";

async function getAccessToken() {
  const auth = new GoogleAuth({
    credentials: serviceAccount,
    scopes: ["https://www.googleapis.com/auth/firebase.messaging"],
  });
  const client = await auth.getClient();
  const token = await client.getAccessToken();
  return token.token;
}

async function sendFCMNotification(title, message) {
  const token = await getAccessToken();

  const body = {
    message: {
      topic: TOPIC,
      notification: { title, body: message },
      android: { priority: "high", notification: { channelId: "default_channel" } },
      apns: { headers: { "apns-priority": "10" } },
    },
  };

  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );

  return await res.json();
}

// 🔹 Admin notification endpoint
app.post("/api/admin/send-notification", async (req, res) => {
  const { title, message } = req.body;
  if (!title || !message) {
    return res.status(400).json({ error: "Title and message are required" });
  }

  try {
    const result = await sendFCMNotification(title, message);
    return res.json({ success: true, result });
  } catch (err) {
    console.error("FCM Error:", err);
    return res
      .status(500)
      .json({ error: "Failed to send notification", details: err });
  }
});

// Error handling
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: "Something went wrong!" });
});

// 404 handler
app.use("*", (req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Start server
app.listen(PORT, () => {
  console.log(`EventEase Backend running on port ${PORT}`);
});
