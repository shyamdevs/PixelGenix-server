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
check(!!env.MONGODB_URI, "MongoDB setting present");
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
