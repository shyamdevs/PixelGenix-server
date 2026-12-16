import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Student } from "../models/learning.js";
export const sign = (data, expiresIn) => jwt.sign(data, process.env.JWT_SECRET, { expiresIn });
export const read = token => { try { return jwt.verify(token, process.env.JWT_SECRET); } catch { return null; } };
export function student(req, res, next) {
  const user = read((req.headers.authorization || "").slice(7));
  if (user?.role !== "student") return res.status(401).json({ message: "Please sign in." });
  req.student = user; next();
}
const router = Router();
router.post("/:mode(login|register)", async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase(), password = String(req.body?.password || "");
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return res.status(400).json({ message: "Enter a valid email and a password of 8+ characters." });
    let user = await Student.findOne({ email });
    if (req.params.mode === "register") {
      if (user) return res.status(409).json({ message: "This email already has an account." });
      user = await Student.create({ email, hash: await bcrypt.hash(password, 10) });
    } else if (!user || !(await bcrypt.compare(password, user.hash))) return res.status(401).json({ message: "Wrong email or password." });
    res.json({ token: sign({ sub: String(user._id), email, role: "student" }, "7d"), email });
  } catch (error) { next(error); }
});
export default router;
