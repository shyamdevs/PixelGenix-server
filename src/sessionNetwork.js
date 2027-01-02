import { isIP } from "node:net";

function address(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  return isIP(raw) && !raw.includes("%")
    ? raw.replace(/^::ffff:(?=\d+\.)/i, "")
    : "";
}

function local(ip) {
  return ip === "::1" || ip === "127.0.0.1";
}

function area(...parts) {
  return [
    ...new Set(
      parts
        .map((value) => {
          if (typeof value !== "string") return "";
          try {
            return decodeURIComponent(value)
              .replace(/[\x00-\x1f\x7f]/g, "")
              .trim()
              .slice(0, 72);
          } catch {
            return "";
          }
        })
        .filter(Boolean),
    ),
  ].join(", ");
}

export function network(req, env = process.env) {
  const vercel = env.VERCEL === "1" && env.VERCEL_ENV !== "development";
  const peer = address(req.socket?.remoteAddress);
  const proxy = env.TRUST_PROXY === "loopback" && local(peer);
  let ip = address(req.ip);
  if (vercel) {
    // Only consume a single platform address. Never pick a client-supplied list entry.
    ip =
      address(req.get("x-vercel-forwarded-for")) ||
      address(req.get("x-real-ip")) ||
      ip;
  } else if (proxy) {
    ip = address(req.get("x-real-ip")) || ip;
  }
  const prefix = vercel
    ? "x-vercel-ip-"
    : proxy && env.ADMIN_GEO_PROXY === "loopback"
      ? "x-pg-geo-"
      : "";
  const read = (key) => (prefix ? req.get(prefix + key) : "");
  return {
    ip,
    location: area(read("city"), read("country-region"), read("country")),
  };
}

export function canCheckLocal(req, env = process.env) {
  return (
    env.NODE_ENV !== "production" &&
    env.VERCEL !== "1" &&
    env.TRUST_PROXY !== "loopback" &&
    local(address(req.socket?.remoteAddress)) &&
    local(address(req.ip)) &&
    ["localhost", "127.0.0.1", "[::1]", "::1"].includes(req.hostname)
  );
}

// Explicit local development check only. No session data or sign-in IP is sent.
export async function checkLocalNetwork() {
  const response = await fetch("https://ipinfo.io/json", {
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error("Network lookup failed");
  const data = await response.json();
  const ip = address(data.ip);
  if (!ip || local(ip)) throw new Error("Invalid response");
  return { ip, location: area(data.city, data.region, data.country) };
}
