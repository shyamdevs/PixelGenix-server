import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { perimeter, listenHost } from "../src/perimeter.js";
import { check } from "../scripts/health-check.mjs";
test("write origin policy and private log fields", async (t) => {
  const logs = [],
    app = express();
  app.use(perimeter(["https://site.example"], (x) => logs.push(x)));
  app.use((_req, res) => res.sendStatus(204));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const call = (origin, method = "POST") =>
    fetch(
      "http://127.0.0.1:" +
        server.address().port +
        "/api/auth/demo?secret=value",
      { method, headers: origin ? { origin } : {} },
    );
  assert.equal((await call("https://site.example")).status, 204);
  assert.equal((await call()).status, 204);
  assert.equal((await call("https://other.example", "GET")).status, 204);
  for (const origin of ["null", "https://site.example.invalid"]) {
    const res = await call(origin);
    assert.equal(res.status, 403);
    assert.equal(JSON.parse(logs.at(-1)).id, res.headers.get("x-request-id"));
  }
  assert.equal(logs.length, 2);
  assert.doesNotMatch(logs.join(), /secret|demo|example/);
});
test("private VPS binding", () => {
  assert.equal(listenHost({ TRUST_PROXY: "loopback" }), "127.0.0.1");
  assert.throws(() =>
    listenHost({ TRUST_PROXY: "loopback", PG_BIND_HOST: "0.0.0.0" }),
  );
});
test("health monitor rejects redirects, bad payloads and unsafe options", async () => {
  const origin = "https://api.example";
  await check(origin, async (url, options) => {
    assert.equal(url.pathname, "/api/health");
    assert.equal(options.redirect, "error");
    return Response.json({ ok: true, service: "pixelgenix-api" });
  });
  await assert.rejects(check(origin, async () => Response.json({ ok: true })));
  await assert.rejects(check("http://api.example", async () => {}));
  await assert.rejects(
    check(origin, async () => new Response(null, { status: 302 })),
  );
});

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("preflight checks reject invalid TLS and public binding without printing credentials", () => {
  const run = (changes) =>
    spawnSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("../scripts/check-security.mjs", import.meta.url),
        ),
      ],
      {
        encoding: "utf8",
        env: {
          DOTENV_CONFIG_PATH: "__no_env_fixture__",
          NODE_ENV: "production",
          PG_TUNNEL: "1",
          TRUST_PROXY: "loopback",
          PG_BIND_HOST: "127.0.0.1",
          PORT: "5000",
          ADMIN_ENCRYPTION_KEY: "1".repeat(64),
          JWT_SECRET: "2".repeat(64),
          CLIENT_ORIGIN: "https://site.example",
          MONGODB_URI: "mongodb+srv://fixture:private@db.example/site",
          STORAGE_PROVIDER: "vps",
          VPS_STORAGE_DIR: "/var/lib/pixelgenix/media",
          PUBLIC_API_ORIGIN: "https://api.example",
          ...changes,
        },
      },
    );
  const good = run({});
  assert.equal(good.status, 0);
  assert.doesNotMatch(good.stdout, /fixture|private@/);
  for (const changes of [
    { PG_BIND_HOST: "0.0.0.0" },
    { MONGODB_URI: "mongodb+srv://db.example/site?tls=false" },
    { MONGODB_URI: "mongodb://db.example/site?tls=true&tlsInsecure=true" },
  ])
    assert.equal(run(changes).status, 1);
});
