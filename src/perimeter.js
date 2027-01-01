import { randomUUID } from "node:crypto";
export function perimeter(origins, log = console.warn) {
  const allowed = new Set(origins);
  return (req, res, next) => {
    const id = randomUUID();
    res.set("X-Request-ID", id);
    const group =
      /^\/api\/(auth|admin|learn|intern-credentials|payments|assistant|messages)(?:\/|$)/i
        .exec(req.path)?.[1]
        ?.toLowerCase() || "other";
    res.once("finish", () => {
      const status = res.statusCode;
      if (status >= 500 || [401, 403, 413, 429].includes(status))
        log(JSON.stringify({ event: "pg-request", id, group, status }));
    });
    // Server integrations still use their own authentication or webhook signatures.
    const origin = req.get("Origin");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      origin !== undefined &&
      !allowed.has(origin)
    )
      return res
        .status(403)
        .set("Cache-Control", "no-store")
        .json({ message: "Origin not allowed." });
    next();
  };
}
export function listenHost(env) {
  if (
    env.PG_BIND_HOST !== undefined &&
    !["127.0.0.1", "0.0.0.0", "::1", "::"].includes(env.PG_BIND_HOST)
  )
    throw Error("Invalid PG_BIND_HOST");
  if (
    env.TRUST_PROXY === "loopback" &&
    env.PG_BIND_HOST &&
    !["127.0.0.1", "::1"].includes(env.PG_BIND_HOST)
  )
    throw Error("Loopback proxy requires private listener");
  return (
    env.PG_BIND_HOST ||
    (env.TRUST_PROXY === "loopback" ? "127.0.0.1" : undefined)
  );
}
