// routes/access.js
import express from "express";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/activate-paid-access", protect, (req, res) => {
  return res.status(403).json({
    message: "Direct paid access activation is disabled. Paid access requires a verified payment.",
  });
});

export default router;
