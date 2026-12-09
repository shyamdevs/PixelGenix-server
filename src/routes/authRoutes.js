import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
const router = Router();
router.post("/login", async (req, res) => {
  const { email, password } = req.body || {};
  const adminEmail = process.env.ADMIN_EMAIL || "admin@pixelgenix.local";
  const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe123!";
  const valid = email === adminEmail && typeof password === "string" && await bcrypt.compare(password, await bcrypt.hash(adminPassword, 10));
  if (!valid) return res.status(401).json({ message: "Invalid email or password." });
  const token = jwt.sign({ sub: adminEmail, role: "admin" }, process.env.JWT_SECRET || "local-development-secret-change-me", { expiresIn: "8h" });
  res.json({ token, admin: { email: adminEmail } });
});
export default router;
