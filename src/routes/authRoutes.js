import { Router } from "express";
import {
  identify,
  presence,
  revoke,
  browser,
  login,
  verify,
  requireAdmin,
  logout,
  overview,
  change,
  confirm,
  limit,
} from "../security.js";
const router = Router();
// Cap distributed attempts for this administrator, independent of device and IP.
router.post(
  "/login",
  browser,
  limit("admin-total", 60, 5, () => "owner"),
  login,
);
router.post("/status", limit("status", 90, 5), browser, (_req, res) =>
  res.json({ ok: true }),
);
router.post(
  "/verify",
  limit("verify", 20, 15),
  browser,
  limit("factor-total", 60, 5, () => "owner"),
  verify,
);
router.post("/logout", requireAdmin, logout);
router.get("/security", requireAdmin, overview);
router.post(
  "/security",
  requireAdmin,
  limit("change", 12, 15),
  browser,
  change,
);
router.post(
  "/confirm",
  requireAdmin,
  limit("confirm", 20, 15),
  browser,
  confirm,
);
router.post("/presence", requireAdmin, identify, presence);
router.post("/revoke", requireAdmin, limit("revoke", 30, 15), revoke);
export default router;
