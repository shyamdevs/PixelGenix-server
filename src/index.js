import {perimeter,listenHost} from "./perimeter.js";
import {webhook} from "./payments.js";
import {serveMedia} from "./storage.js";
import credentialRoutes from "./credentialRoutes.js";
import internRoutes from "./internRoutes.js";
import "dotenv/config";
import express from "express";
import {headers, protect, limit} from "./security.js";
import cors from "cors";
import compression from "compression";

import { connectDatabase } from "./db.js";
import authRoutes from "./routes/authRoutes.js";
import homeRoutes from "./homeRoutes.js";
import publicRoutes from "./routes/publicRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import clickSoundRoutes from "./routes/clickSound.js";
import teamContactRoutes from "./routes/teamContact.js";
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
const origins=(process.env.CLIENT_ORIGIN||"http://localhost:3000").split(",").map(value=>value.trim().replace(/\/$/,"")).filter(Boolean);
app.use(perimeter(origins));
app.use(cors({origin:origins,maxAge:86400,exposedHeaders:["Retry-After","X-Request-ID"]}));
// Body limits are applied per route after database setup.
serveMedia(app);
// Health + root answer without the database (so the link always shows the status message, even while MongoDB connects).
app.get("/", (_req, res) => res.json({ status :"true" }));
app.get("/api/health", (_req, res) => res.json({ ok: true, service: "pixelgenix-api" }));
// Database: connected once per process (on Vercel: once per warm serverless instance), then reused by every request.
let dbReady;
const ensureDb = () => (dbReady ||= connectDatabase()
  .then(() => syncCodePages().catch(error => console.error("[code-pages] sync failed:", error.name)))
  .catch(error => { dbReady = null; throw error; }));
app.use(async (_req, _res, next) => { try { await ensureDb(); next(); } catch (error) { next(error); } });
app.post("/api/security/csp-report", limit("csp-reports",30,10),express.json({type:["application/csp-report","application/reports+json"],inflate:false,limit:"16kb"}),(req,res)=>{
 const report=req.body?.["csp-report"]||req.body?.[0]?.body
 if(report){
 const directive=report["effective-directive"]||report.effectiveDirective
 const uri=report["blocked-uri"]||report.blockedURL
 const kind=["inline","eval","data","blob","self"].includes(uri)?uri:typeof uri==="string"&&uri.startsWith("https://checkout.razorpay.com/")?"checkout":"other"
 console.info("[csp]",["script-src","script-src-attr","script-src-elem"].includes(directive)?directive:"other",kind)
 }
 res.sendStatus(204)
});
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit:"256kb", inflate:false }), webhook);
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
app.use("/api", teamContactRoutes);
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
  if (res.headersSent) return _next(err);
  if(err.code==="PG_BLOCKED"||err.code==="PG_MEDIA") return res.status(415).json({message:"File rejected by media validation."});
  if(err.code==="PG_FULL"||err.code==="PG_SCAN") return res.status(503).json({message:"Storage unavailable. Contact the administrator."});
  if (err.name === "CastError" || err.name === "ValidationError" || err.name === "StrictModeError") return res.status(400).json({message:"Check your submitted values."});
  if (err.type === "entity.too.large") return res.status(413).json({ message: "Request too large." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON." });
  if (err.type === "encoding.unsupported") return res.status(415).json({ message: "Unsupported encoding." });
  console.error("[api]", err.name, err.code || "request failed");
  res.status(500).json({ message: "Something went wrong on the server." });
});
export default app; // Vercel runs the exported Express app (no app.listen there)

if (!process.env.VERCEL) { // local / VPS: start the server like before
  ensureDb()
    .then(() => app.listen(PORT, listenHost(process.env), () => console.log(`Pixelgenix API running on ${PORT}`)))
    .catch(error => { console.error("Unable to start Pixelgenix API:", error.name); process.exit(1); });
}



