import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { issue, redeem, validEmail } from "../src/studentCodes.js";
import "../src/routes/learnAuth.js";
import "../src/routes/profileRoutes.js";
import "../src/credentialRoutes.js";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
const email = "student@example.test",
  user = { _id: "test", authVersion: "v1" };
function store() {
  let row;
  return {
    async findOneAndUpdate(q, u) {
      if (u.$set) {
        if (row && row.lastSentAt > q.$or[0].lastSentAt.$lte)
          throw Object.assign(Error(), { code: 11000 });
        row = { _id: "1", ...u.$set };
      } else {
        if (
          !row ||
          row.expiresAt <= q.expiresAt.$gt ||
          row.attempts >= q.attempts.$lt
        )
          return null;
        row.attempts++;
      }
      return { ...row };
    },
    async findOneAndDelete(q) {
      if (
        !row ||
        row.codeHash !== q.codeHash ||
        row.expiresAt <= q.expiresAt.$gt
      )
        return null;
      const out = row;
      row = null;
      return out;
    },
    async deleteOne() {
      row = null;
    },
    expire() {
      row.expiresAt = new Date(0);
    },
  };
}
test("one delivery and one redemption under concurrency", async () => {
  const db = store();
  const [first, second] = await Promise.all(
    [1, 2].map(() => issue(db, email, "reset", email, user)),
  );
  assert.equal(second, null);
  const use = () => redeem(db, email, "reset", email, user, first.devCode);
  assert.deepEqual(await Promise.all([use(), use()]), [true, false]);
});
test("codes expire and stay bound to account version, address and purpose", async () => {
  const db = store(),
    { devCode: c } = await issue(db, email, "reset", email, user);
  for (const [purpose, address, student] of [
    ["signup", email, user],
    ["reset", "new@example.test", user],
    ["reset", email, { ...user, authVersion: "v2" }],
    ["reset", email, { ...user, _id: "new" }],
  ])
    assert.equal(await redeem(db, email, purpose, address, student, c), false);
  db.expire();
  assert.equal(await redeem(db, email, "reset", email, user, c), false);
  assert(!validEmail("a@b@c.com"));
  assert(validEmail(email));
});
test("failed delivery removed, five incorrect attempts exhaust the code", async () => {
  const db = store();
  await assert.rejects(
    issue(db, email, "reset", email, user, () => {
      throw Error();
    }),
  );
  const { devCode: c } = await issue(db, email, "reset", email, user);
  for (let i = 0; i < 5; i++)
    assert.equal(
      await redeem(
        db,
        email,
        "reset",
        email,
        user,
        c === "000000" ? "111111" : "000000",
      ),
      false,
    );
  assert.equal(await redeem(db, email, "reset", email, user, c), false);
});

import express from "express";
import { once } from "node:events";
import nodemailer from "nodemailer";
import mongoose from "mongoose";
import auth from "../src/routes/learnAuth.js";
import { Student, PendingReset } from "../src/models/learning.js";
test("reset API returns uniform public responses and accepts one use", async (t) => {
  const db = store();
  let sent,
    version = "v1";
  Object.assign(process.env, {
    SMTP_HOST: "smtp.example.test",
    SMTP_USER: email,
    SMTP_PASS: "fixture",
  });
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (m) => {
      sent = m.subject.slice(0, 6);
    },
  }));
  t.mock.method(
    mongoose.models.PgAccess.collection,
    "findOneAndUpdate",
    async () => ({ count: 1 }),
  );
  t.mock.method(Student, "findOne", async (q) =>
    q.email === email
      ? { ...user, email, authVersion: version, hash: "fixture" }
      : null,
  );
  t.mock.method(Student, "updateOne", async (q, u) => {
    assert.equal(q.authVersion, version);
    version = u.$set.authVersion;
    return { modifiedCount: 1 };
  });
  for (const name of ["findOneAndUpdate", "findOneAndDelete", "deleteOne"])
    t.mock.method(PendingReset, name, db[name]);
  const app = express();
  app.use(express.json(), auth);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  async function post(path, data) {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/forgot/" + path,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );
    return [response.status, await response.json()];
  }
  const [known, unknown] = await Promise.all([
    post("start", { email }),
    post("start", { email: "absent@example.test" }),
  ]);
  assert.deepEqual(known, unknown);
  assert.deepEqual(known, [200, { ok: true, resendIn: 30 }]);
  assert.match(sent, /^\d{6}$/);
  const [status, { proof }] = await post("verify", { email, code: sent });
  assert.equal(status, 200);
  assert.equal((await post("verify", { email, code: sent }))[0], 400);
  const data = { email, proof, password: "a-new-example-password" };
  assert.equal((await post("reset", data))[0], 200);
  assert.equal((await post("reset", data))[0], 403);
});
