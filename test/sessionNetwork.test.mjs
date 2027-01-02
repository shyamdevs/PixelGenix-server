import test from "node:test";
import assert from "node:assert/strict";
import {
  network,
  canCheckLocal,
  checkLocalNetwork,
} from "../src/sessionNetwork.js";
const request = (headers = {}, ip = "::1") => ({
  hostname: "localhost",
  ip,
  socket: { remoteAddress: ip },
  get: (key) => headers[key],
});
test("direct loopback stays local and ignores inbound proxy metadata", () => {
  const req = request({
    "x-real-ip": "192.0.2.10",
    "x-vercel-ip-city": "Jaipur",
    "x-pg-geo-city": "Jaipur",
  });
  assert.deepEqual(network(req, {}), { ip: "::1", location: "" });
  assert(canCheckLocal(req, {}));
  assert(!canCheckLocal(req, { NODE_ENV: "production" }));
  assert(!canCheckLocal(req, { TRUST_PROXY: "loopback" }));
  assert(!canCheckLocal(request({}, "192.0.2.10"), {}));
});
test("Vercel address and encoded city", () => {
  const req = request({
    "x-vercel-forwarded-for": "203.0.113.23",
    "x-vercel-ip-city": "New%20Delhi",
    "x-vercel-ip-country-region": "DL",
    "x-vercel-ip-country": "IN",
  });
  assert.deepEqual(network(req, { VERCEL: "1" }), {
    ip: "203.0.113.23",
    location: "New Delhi, DL, IN",
  });
  assert(!canCheckLocal(req, { VERCEL: "1" }));
});
test("configured local reverse proxy only", () => {
  const env = { TRUST_PROXY: "loopback", ADMIN_GEO_PROXY: "loopback" };
  const h = {
    "x-real-ip": "::ffff:192.0.2.5",
    "x-pg-geo-city": "Jaipur",
    "x-pg-geo-country": "IN",
  };
  assert.deepEqual(network(request(h), env), {
    ip: "192.0.2.5",
    location: "Jaipur, IN",
  });
  assert.deepEqual(network(request(h, "2001:db8::5"), env), {
    ip: "2001:db8::5",
    location: "",
  });
});
test("local lookup displays only address and approximate area", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://ipinfo.io/json");
    assert.deepEqual(options.headers, { Accept: "application/json" });
    return Response.json({
      ip: "203.0.113.5",
      city: "Jaipur",
      region: "Rajasthan",
      country: "IN",
      loc: "omit",
    });
  });
  assert.deepEqual(await checkLocalNetwork(), {
    ip: "203.0.113.5",
    location: "Jaipur, Rajasthan, IN",
  });
});
