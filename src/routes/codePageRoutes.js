import { Router } from "express";
import { requireAdmin } from "../auth.js";
import { syncCodePages, resetFromCode } from "../code-pages/sync.js";
const router = Router();
router.use(requireAdmin);
router.get("/", async (_req, res, next) => {
  try { res.json(await syncCodePages()); } catch (error) { next(error); }
});
router.post("/sync", async (_req, res, next) => {
  try { res.json(await syncCodePages({ force: true })); } catch (error) { next(error); }
});
router.post("/reset", async (req, res, next) => {
  try {
    const result = await resetFromCode(String(req.body?.slug || ""));
    if (!result) return res.status(404).json({ message: "No code file found for this page." });
    res.json(result);
  } catch (error) { next(error); }
});
export default router;
