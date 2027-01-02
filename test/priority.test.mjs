import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import publicRoutes from "../src/routes/publicRoutes.js";
import assistant from "../src/routes/assistant.js";
import MenuConfig from "../src/models/MenuConfig.js";
import Message from "../src/models/Message.js";
import { TemplateSub, TemplateOwn } from "../src/models/learning.js";
import { claimTemplate } from "../src/templateClaims.js";

async function serve(t, router) {
  const server = express().use(express.json(), router).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  return (path, options) =>
    fetch("http://127.0.0.1:" + server.address().port + path, options);
}

test("public menu and individual pages omit unpublished posts without changing stored posts", async (t) => {
  const blogs = Object.freeze([
    { published: true, title: "Live" },
    { published: false, title: "Draft-only" },
    { title: "Draft-only" },
  ]);
  const items = [
    {
      id: "p",
      slug: "test-parent",
      label: "Test parent",
      pageContent: { blogs },
      items: [
        {
          id: "c",
          slug: "test-child",
          label: "Test child",
          pageContent: { blogs, templates: [{ downloadUrl: "private-file" }] },
        },
      ],
    },
  ];
  t.mock.method(MenuConfig, "findOne", () => ({
    select: () => ({ lean: async () => ({ items }) }),
  }));
  t.mock.method(MenuConfig, "findOneAndUpdate", (_, update) => ({
    lean: async () => update.$set,
  }));
  const get = await serve(t, publicRoutes);
  const response = await get("/menu?full=1");
  assert.equal(response.headers.get("cache-control"), "no-store");
  const menu = await response.json();
  assert.doesNotMatch(JSON.stringify(menu), /Draft-only|private-file/);
  const parent = menu.find((row) => row.id === "p");
  for (const row of [parent, parent.items[0]]) {
    assert.deepEqual(row.pageContent.blogs, [blogs[0]]);
    const page = await (await get("/pages/" + row.slug)).json();
    assert.deepEqual(page.pageContent.blogs, [blogs[0]]);
  }
  assert.equal(items[0].pageContent.blogs.length, 3);
  assert.equal(items[0].items[0].pageContent.blogs.length, 3);
  assert.equal(
    (await (await get("/menu")).json()).find((row) => row.id === "p")
      .pageContent,
    undefined,
  );
});

test("handoff saves a reason with contact details and rejects blank reasons", async (t) => {
  delete process.env.CARE_EMAIL;
  const save = t.mock.method(Message, "create", async () => {});
  const get = await serve(t, assistant);
  const send = (reason) =>
    get("/handoff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.org", reason }),
    });
  assert.equal((await send("   ")).status, 400);
  assert.equal((await send(" Need help ")).status, 200);
  assert.equal(save.mock.callCount(), 1);
  assert.equal(save.mock.calls[0].arguments[0].answers[0].value, "Need help");
});

test(
  "claims serialize at the limit and repeat claims remain free",
  { skip: !process.env.PG_TEST_MONGO_URI },
  async (t) => {
    const dbName = "pg_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(process.env.PG_TEST_MONGO_URI, {
      dbName,
      serverSelectionTimeoutMS: 10000,
    });
    t.after(async () => {
      try {
        if (mongoose.connection.name === dbName)
          await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    });
    await Promise.all([TemplateSub.init(), TemplateOwn.init()]);
    const student = "sample";
    const take = (templateId) => claimTemplate(student, { templateId });
    assert.equal((await take("none")).code, "NO_PLAN");
    const sub = await TemplateSub.create({
      student,
      orderId: "example",
      paid: true,
      downloadLimit: 2,
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + 60000),
    });
    await TemplateOwn.create({
      student,
      templateId: "previous",
      sub: String(sub._id),
    });
    const results = await Promise.all(
      ["one", "two", "three", "four"].map(take),
    );
    assert.equal(results.filter((r) => r.added).length, 1);
    assert.equal(results.filter((r) => r.code === "LIMIT").length, 3);
    assert.equal((await take("previous")).added, false);
    assert.equal(await TemplateOwn.countDocuments({ student }), 2);
    await TemplateSub.updateOne(
      { _id: sub._id },
      { $set: { downloadLimit: 0 } },
    );
    const repeat = await Promise.all([take("same"), take("same")]);
    assert.deepEqual(repeat.map((r) => r.added).sort(), [false, true]);
    assert.equal(await TemplateOwn.countDocuments({ student }), 3);
    await TemplateSub.updateOne(
      { _id: sub._id },
      { $set: { expiresAt: new Date(0) } },
    );
    assert.equal((await take("previous")).code, "NO_PLAN");
  },
);

test("quota checks and creation use a single transaction after writing the plan", async (t) => {
  const session = {};
  const calls = [];
  const sub = { _id: "existing", downloadLimit: 1 };
  let used = 0;
  t.mock.method(TemplateSub.db, "transaction", (callback) => callback(session));
  t.mock.method(
    TemplateSub,
    "findOneAndUpdate",
    async (filter, update, options) => {
      assert.equal(filter.student, "student");
      assert.equal(filter.paid, true);
      assert.ok(filter.expiresAt.$gt instanceof Date);
      assert.equal(options.session, session);
      assert.equal(update.$inc.claimRevision, 1);
      calls.push("lock");
      return sub;
    },
  );
  const query = (op, result) => ({
    session(s) {
      assert.equal(s, session);
      calls.push(op);
      return result;
    },
  });
  t.mock.method(TemplateOwn, "exists", () => query("ownership", false));
  t.mock.method(TemplateOwn, "countDocuments", (filter) => {
    assert.deepEqual(filter, { sub: "existing" });
    return query("count", used);
  });
  t.mock.method(TemplateOwn, "create", async ([row], options) => {
    assert.equal(options.session, session);
    assert.equal(row.sub, "existing");
    calls.push("insert");
    used++;
  });
  assert.equal(
    (await claimTemplate("student", { templateId: "one" })).added,
    true,
  );
  assert.equal(
    (await claimTemplate("student", { templateId: "two" })).code,
    "LIMIT",
  );
  assert.deepEqual(calls, [
    "lock",
    "ownership",
    "count",
    "insert",
    "lock",
    "ownership",
    "count",
  ]);
});
