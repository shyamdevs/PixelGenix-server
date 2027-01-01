import {serveMedia} from "./storage.js";
import credentialRoutes from "./credentialRoutes.js";
import internRoutes from "./internRoutes.js";
import "dotenv/config";
import express from "express";
import {headers, protect} from "./security.js";
import cors from "cors";
import compression from "compression";

import { connectDatabase } from "./db.js";
import authRoutes from "./routes/authRoutes.js";
import homeRoutes from "./homeRoutes.js";
import publicRoutes from "./routes/publicRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import clickSoundRoutes from "./routes/clickSound.js";
import designAiRoutes from "./routes/designAiRoutes.js";
import codePageRoutes from "./routes/codePageRoutes.js";
import { publicMessages, adminMessages } from "./routes/messageRoutes.js";
import { syncCodePages } from "./code-pages/sync.js";

import learnAuth from "./routes/learnAuth.js";
import libraryRoutes from "./routes/libraryRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import learnRoutes from "./routes/learnRoutes.js";
import assistant from "./routes/assistant.js";
import templateRoutes from "./routes/templateRoutes.js";
import userAdmin from "./routes/userAdmin.js";
import courseAdmin from "./routes/courseAdmin.js";

const app = express();
app.disable("x-powered-by");
app.use(headers);
const PORT = Number(process.env.PORT || 5000);

app.use(compression({ threshold: 1024 })); // gzip/brotli-style compression: the menu / page / course JSON shrinks ~5-10x
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || "http://localhost:3000", maxAge: 86400 })); // maxAge: browsers remember the preflight answer for a day
// Body limits are applied per route after database setup.
serveMedia(app);
// Health + root answer without the database (so the link always shows the status message, even while MongoDB connects).
app.get("/", (_req, res) => res.json({ status :"true" }));
app.get("/api/health", (_req, res) => res.json({ ok: true, service: "pixelgenix-api" }));
// Database: connected once per process (on Vercel: once per warm serverless instance), then reused by every request.
let dbReady;
const ensureDb = () => (dbReady ||= connectDatabase()
  .then(() => syncCodePages().catch(error => console.error("[code-pages] sync failed:", error.message)))
  .catch(error => { dbReady = null; throw error; }));
app.use(async (_req, _res, next) => { try { await ensureDb(); next(); } catch (error) { next(error); } });
protect(app, express);
app.use("/api/auth", authRoutes);
app.use("/api/learn/auth", learnAuth);
app.use("/api/learn/profile", profileRoutes);
app.use("/api/learn/templates", templateRoutes);
app.use("/api/learn", libraryRoutes);
app.use("/api/learn", learnRoutes);
app.use("/api/admin/courses", courseAdmin);
app.set("trust proxy", process.env.VERCEL === "1" ? 1 : process.env.TRUST_PROXY === "loopback" ? "loopback" : false);
app.use("/api", clickSoundRoutes);
app.use("/api", publicMessages);
app.use("/api", homeRoutes);
app.use("/api", internRoutes);
app.use("/api", credentialRoutes);
app.use("/api", publicRoutes);
app.use("/api/admin/uploads", uploadRoutes);
app.use("/api/admin/messages", adminMessages);
app.use("/api/admin/design-ai", designAiRoutes);
app.use("/api/admin/code-pages", codePageRoutes);
app.use("/api/assistant", assistant);
app.use("/api/admin/users", userAdmin);
app.use("/api/admin", adminRoutes);
app.use((err, _req, res, _next) => {
  if (err.type === "entity.too.large") return res.status(413).json({ message: "Request too large." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON." });
  if (err.type === "encoding.unsupported") return res.status(415).json({ message: "Unsupported encoding." });
  console.error("[api]", err.name, err.code || "request failed");
  res.status(500).json({ message: "Something went wrong on the server." });
});
export default app; // Vercel runs the exported Express app (no app.listen there)

if (!process.env.VERCEL) { // local / VPS: start the server like before
  ensureDb()
    .then(() => app.listen(PORT, () => console.log(`Pixelgenix API running on ${PORT}`)))
    .catch(error => { console.error("Unable to start Pixelgenix API:", error.message); process.exit(1); });
}
