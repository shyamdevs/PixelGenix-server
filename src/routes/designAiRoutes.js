import { Router } from "express";
import { requireAdmin } from "../auth.js";

const router = Router();
router.use(requireAdmin);
const IMAGE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;
const MAX_IMAGE_CHARS = 6_900_000; // about 5 MB, the model's per-image limit

/** Sends the design image slices + prompt to the model and returns the generated design.md text. */
router.post("/", async (req, res, next) => {
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), 180_000);
  try {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return res.status(503).json({ message: "AI import is not set up. Add ANTHROPIC_API_KEY to server/.env and restart the server." });
    const prompt = String(req.body?.prompt || "").slice(0, 40_000);
    const raw = Array.isArray(req.body?.images) ? req.body.images.slice(0, 12) : [];
    const images = raw.map(value => IMAGE.exec(String(value))).filter(Boolean);
    if (!prompt) return res.status(400).json({ message: "Nothing to convert." });
    if (images.length !== raw.length || images.some(match => match[2].length > MAX_IMAGE_CHARS)) return res.status(400).json({ message: "One of the design image parts is invalid or too large." });
    const content = [...images.map(([, mediaType, data]) => ({ type: "image", source: { type: "base64", media_type: mediaType, data } })), { type: "text", text: prompt }];
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: timer.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 12000, messages: [{ role: "user", content }] }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(502).json({ message: `The AI service rejected the request: ${data?.error?.message || response.status}` });
    const text = (data.content || []).filter(block => block.type === "text").map(block => block.text).join("\n").trim();
    res.json({ md: text.replace(/^```(?:markdown|md)?\s*\n/i, "").replace(/\n```\s*$/, "") });
  } catch (error) {
    if (error.name === "AbortError") return res.status(504).json({ message: "The AI service took too long. Try a smaller image." });
    next(error);
  } finally { clearTimeout(timeout); }
});
export default router;
