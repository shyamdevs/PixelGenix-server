import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createHash, randomBytes } from "node:crypto";
import { requireAdmin, overview } from "../src/security.js";
const hash = (x) => createHash("sha256").update(x).digest("hex");
test("session checks, activity redaction and network policy", async (t) => {
  process.env.ADMIN_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.ADMIN_LOGIN_ALERTS = "false";
  process.env.ADMIN_SESSION_VERSION = "test";
  const db = mongoose.models.PgAccess.collection;
  const owner = {
    _id: "owner",
    version: "v",
    email: "demo@example.test",
    recovery: [],
  };
  const raw = randomBytes(32).toString("hex");
  const session = {
    _id: "session:" + hash(raw),
    kind: "session",
    agentHash: hash("Browser"),
    binding: hash("v:test"),
    details: { ip: "192.0.2.1" },
    lastSeen: new Date(),
    expires: new Date(Date.now() + 50000),
  };
  const events = [];
  let revoked = false;
  t.mock.method(db, "findOne", async (q) =>
    q._id === "owner"
      ? owner
      : q._id === session._id && !revoked && q.binding === session.binding
        ? session
        : null,
  );
  t.mock.method(db, "deleteOne", async (q) => ({
    deletedCount: Number((revoked = q._id === session._id)),
  }));
  t.mock.method(db, "insertOne", async (row) => events.push(row));
  t.mock.method(db, "find", (q) => ({
    sort() {
      return this;
    },
    limit() {
      return this;
    },
    async toArray() {
      return q.kind === "activity" ? events : [];
    },
  }));
  const run = async (agent, ip) => {
    const req = {
      headers: { authorization: "Bearer " + raw },
      get: (k) => (k === "user-agent" ? agent : ""),
      ip,
      socket: {},
      body: { password: "never-log", otp: "never-log" },
    };
    const res = {
      set() {},
      status(n) {
        this.code = n;
        return this;
      },
      json(x) {
        this.data = x;
      },
    };
    await new Promise((resolve, reject) => {
      res.json = (x) => {
        res.data = x;
        resolve();
      };
      requireAdmin(req, res, (e) =>
        e ? reject(e) : overview(req, res, reject),
      );
    });
    return res;
  };
  process.env.ADMIN_STRICT_IP = "true";
  assert.equal((await run("Browser", "192.0.2.2")).code, 401);
  assert(revoked);
  assert.equal((await run("Browser", "192.0.2.1")).code, 401);
  revoked = false;
  process.env.ADMIN_STRICT_IP = "false";
  const ok = await run("Browser", "192.0.2.2");
  assert.equal(ok.data.activity[0].ip, "192.0.2.2");
  assert.equal((await run("Different", "192.0.2.2")).code, 401);
  assert(revoked);
  assert.equal(events.length, 2);
  assert(!JSON.stringify(events).includes(raw));
  assert.doesNotMatch(JSON.stringify(events), /never-log|192\.0\.2/);
});
