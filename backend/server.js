require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const authRoutes = require("./src/routes/authRoutes");
const customerRoutes = require("./src/routes/customerRoutes");
const measurementRoutes = require("./src/routes/measurementRoutes");
const leadRoutes = require("./src/routes/leadRoutes");
const orderRoutes = require("./src/routes/orderRoutes");

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, max: 40 }));
app.use("/api/auth", authRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/measurements", measurementRoutes);
app.use("/api/leads", leadRoutes);
app.use("/api/orders", orderRoutes);

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "Peterson Sales API" }));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ message: err.message || "Server error" });
});

const PORT = process.env.PORT || 5000;
async function start() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is missing in .env");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes("replace_this")) {
    throw new Error("Set a strong JWT_SECRET in backend/.env before starting.");
  }
  await mongoose.connect(process.env.MONGO_URI);
  console.log("MongoDB connected");
  app.listen(PORT, () => console.log(`Peterson API running on http://localhost:${PORT}`));
}
start().catch((error) => {
  console.error("Startup failed:", error.message);
  process.exit(1);
});
