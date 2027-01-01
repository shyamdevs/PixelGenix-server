// Run from the backend folder in the intended deployment environment.
import "dotenv/config";
const env = process.env;
let failed = false;
function check(ok, label) {
  console.log(ok ? "OK" : "CHECK", label);
  if (!ok) failed = true;
}
check(env.NODE_ENV === "production", "NODE_ENV is production");
check(
  env.ALLOW_LOCAL_OTP !== "1" && env.ADMIN_FIELD_ERRORS !== "true",
  "Local OTP and detailed sign-in errors disabled",
);
check(
  /^[a-fA-F0-9]{64}$/.test(env.ADMIN_ENCRYPTION_KEY || ""),
  "Admin encryption key format",
);
check(
  Buffer.byteLength(env.JWT_SECRET || "") >= 32 &&
    env.JWT_SECRET !== env.ADMIN_ENCRYPTION_KEY,
  "Independent JWT secret length",
);
function dbOK(uri) {
  if (!/^mongodb(\+srv)?:\/\//i.test(uri || "")) return false;
  const q = new URLSearchParams(uri.split("?")[1] || "");
  let tls = uri.toLowerCase().startsWith("mongodb+srv://");
  for (const [k, v] of q) {
    const key = k.toLowerCase(),
      value = v.toLowerCase();
    if (["tls", "ssl"].includes(key)) {
      if (value !== "true") return false;
      tls = true;
    }
    if (
      [
        "tlsinsecure",
        "tlsallowinvalidcertificates",
        "tlsallowinvalidhostnames",
      ].includes(key) &&
      value !== "false"
    )
      return false;
  }
  return tls;
}
check(dbOK(env.MONGODB_URI), "MongoDB TLS URI with certificate verification");
if (env.PG_TUNNEL === "1") {
  check(
    env.TRUST_PROXY === "loopback" &&
      env.PG_BIND_HOST === "127.0.0.1" &&
      env.PORT === "5000" &&
      !env.VERCEL,
    "Local Tunnel listener and proxy",
  );
  check(
    env.STORAGE_PROVIDER === "vps" &&
      env.VPS_STORAGE_DIR === "/var/lib/pixelgenix/media",
    "Dedicated VPS media directory",
  );
  check(!env.ADMIN_GEO_PROXY, "Do not accept unverified geolocation headers");
}
check(
  env.CLIENT_ORIGIN?.split(",").every((o) => {
    try {
      const u = new URL(o.trim());
      return u.protocol === "https:" && u.origin === o.trim();
    } catch {
      return false;
    }
  }),
  "Exact HTTPS frontend origins, without trailing slashes",
);
if (
  env.RAZORPAY_KEY_ID ||
  env.RAZORPAY_KEY_SECRET ||
  env.RAZORPAY_WEBHOOK_SECRET
) {
  check(
    !!env.RAZORPAY_KEY_ID && !!env.RAZORPAY_KEY_SECRET,
    "Razorpay API settings paired",
  );
  check(
    !!env.RAZORPAY_WEBHOOK_SECRET &&
      env.RAZORPAY_WEBHOOK_SECRET !== env.RAZORPAY_KEY_SECRET,
    "Independent webhook secret",
  );
}
if (env.ADMIN_LOGIN_ALERTS === "true")
  check(
    !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS),
    "Admin notification settings",
  );
if (env.STORAGE_PROVIDER === "vps") {
  check(
    env.VERCEL !== "1" &&
      !!env.VPS_STORAGE_DIR &&
      env.PUBLIC_API_ORIGIN?.startsWith("https://"),
    "VPS origin and directory",
  );
  if (!env.VPS_CLAMSCAN_PATH)
    console.log("NOTICE VPS malware scanning not configured");
}
if (env.STORAGE_PROVIDER === "cloudinary")
  check(
    !!(
      env.CLOUDINARY_CLOUD_NAME &&
      env.CLOUDINARY_API_KEY &&
      env.CLOUDINARY_API_SECRET
    ),
    "Cloudinary settings",
  );
console.log(
  "Local configuration checks only. No secrets printed or connections made.",
);
if (failed) process.exitCode = 1;
