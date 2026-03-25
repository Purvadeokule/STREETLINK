const express = require("express");
const cors = require("cors");
require("dotenv").config();

const { initDatabase } = require("./config/db");

const app = express();
let databaseReadyPromise;

function ensureDatabaseReady() {
  if (!databaseReadyPromise) {
    databaseReadyPromise = initDatabase().catch((error) => {
      databaseReadyPromise = null;
      throw error;
    });
  }

  return databaseReadyPromise;
}

app.use(cors());
app.use(express.json());
app.use(async (_req, _res, next) => {
  try {
    await ensureDatabaseReady();
    next();
  } catch (error) {
    next(error);
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "StreetLink API" });
});

app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/products", require("./routes/productRoutes"));
app.use("/api/orders", require("./routes/orderRoutes"));
app.use("/api/payments", require("./routes/paymentRoutes"));
app.use("/api/dashboard", require("./routes/dashboardRoutes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));
app.use("/api/messages", require("./routes/messageRoutes"));
app.use("/api/ratings", require("./routes/ratingRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: "Unexpected server error." });
});

module.exports = {
  app,
  ensureDatabaseReady,
};
