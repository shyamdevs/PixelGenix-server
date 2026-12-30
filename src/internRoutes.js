import { Router } from "express";
import mongoose from "mongoose";
import { requireAdmin } from "./auth.js";
const routes = Router();
const Directory =
  mongoose.models.InternDirectory ||
  mongoose.model(
    "InternDirectory",
    new mongoose.Schema({
      _id: String,
      revision: Number,
      roles: [mongoose.Schema.Types.Mixed],
      people: [mongoose.Schema.Types.Mixed],
      briefs: { type: [mongoose.Schema.Types.Mixed], default: undefined },
      design: mongoose.Schema.Types.Mixed,
    }),
  );
const defaults = [
  [
    "web",
    "Web Development Intern",
    "Build responsive websites and web applications.",
    "HTML, CSS, JavaScript, React, Next.js",
    "Build a responsive page from a design.\nConnect a form to an API and handle errors.\nTest accessibility, loading speed and mobile layouts.",
    "Build a searchable product catalogue with filters and a saved list.",
  ],
  [
    "design",
    "UI/UX Design Intern",
    "Turn a user problem into a testable prototype.",
    "Figma, Wireframes, Prototyping",
    "Map the steps in a user flow.\nDesign reusable components in Figma.\nRun a usability session and revise your prototype.",
    "Redesign the booking flow for a local clinic.",
  ],
  [
    "data",
    "Data Analytics Intern",
    "Use business questions to guide an analysis.",
    "Python, SQL, Power BI",
    "Clean a messy dataset and document assumptions.\nJoin tables and compare trends.\nExplain your findings through a dashboard.",
    "Explore a sample sales dataset and explain changes in repeat purchases.",
  ],
  [
    "marketing",
    "Digital Marketing Intern",
    "Plan content and measure how audiences respond.",
    "SEO, Analytics, Copywriting",
    "Research a search audience.\nWrite a brief and draft a landing page.\nCompare campaign results and suggest a follow-up test.",
    "Create a search campaign brief and measurement plan.",
  ],
].map(([id, title, summary, skills, learn, project]) => ({
  id,
  title,
  summary,
  skills: skills.split(", "),
  learn,
  project,
  open: false,
  details: "",
}));
const load = async () =>
  (await Directory.findById("main").lean()) || {
    roles: defaults,
    people: [],
    revision: 0,
  };
function check(test, message) {
  if (!test) throw Error(message);
}
const str = (value, max = 160) => {
  const s = String(value ?? "").trim();
  check(s.length <= max, "Please shorten the text to " + max + " characters.");
  return s;
};
const dateOK = (value) =>
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
function url(value, linked = false) {
  const s = str(value, 1800);
  if (!s || (!linked && /^\/uploads\/[\w./%-]+$/.test(s))) return s;
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    throw Error("Please enter a complete URL.");
  }
  check(
    ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password,
    "Use an HTTP or HTTPS URL.",
  );
  if (linked)
    check(
      parsed.protocol === "https:" &&
        /(^|\.)linkedin\.com$/.test(parsed.hostname) &&
        /^\/in\/[^/]+/.test(parsed.pathname),
      "Use a LinkedIn profile URL beginning with https://www.linkedin.com/in/",
    );
  return s;
}
function common(row, seen) {
  const id = str(row.id, 80);
  check(/^[a-z0-9-]+$/.test(id) && !seen.has(id), "Missing or duplicate ID.");
  seen.add(id);
  const skills = [
    ...new Set(
      (Array.isArray(row.skills) ? row.skills : [])
        .map((x) => str(x, 50))
        .filter(Boolean),
    ),
  ];
  check(skills.length <= 30, "Choose up to 30 skills.");
  return { id, skills };
}
function media(image) {
  return {
    kind: "image",
    source: image?.source === "upload" ? "upload" : "url",
    url: url(image?.url),
  };
}
function initial(roles) {
  return roles
    .filter((r) => r.project)
    .map((r) => ({
      id: r.id,
      title: r.title.replace(/ Intern$/i, ""),
      summary: r.project,
      role: r.id,
      skills: r.skills,
      visible: true,
    }));
}
export function clean(body) {
  check(
    Array.isArray(body.roles) &&
      Array.isArray(body.people) &&
      body.roles.length <= 100 &&
      body.people.length <= 1500,
    "Check the directory size.",
  );
  const roleIds = new Set(),
    personIds = new Set();
  const roles = body.roles.map((r) => {
    const role = {
      ...common(r, roleIds),
      title: str(r.title),
      image: media(r.image),
      summary: str(r.summary, 350),
      learn: str(r.learn, 4000),
      project: str(r.project, 1000),
      details: str(r.details, 1400),
      open: r.open === true,
    };
    check(
      role.title && role.summary && role.learn && role.skills.length,
      "Add the role name, summary, learning outcomes and skills.",
    );
    return role;
  });
  const people = body.people.map((r) => {
    const p = {
      ...common(r, personIds),
      name: str(r.name),
      role: str(r.role),
      status: r.status,
      photo: {
        kind: "image",
        source: r.photo?.source === "upload" ? "upload" : "url",
        url: url(r.photo?.url),
      },
      start: str(r.start),
      end: str(r.end),
      duration: str(r.duration),
      journey: str(r.journey, 2500),
      project: str(r.project, 2500),
      feedback: str(r.feedback, 1800),
      linkedin: url(r.linkedin, true),
      visible: r.visible === true,
      approved: r.approved === true,
      consent: r.consent === true,
      shareFeedback: r.shareFeedback === true,
      shareLinkedin: r.shareLinkedin === true,
    };
    check(
      p.name && roleIds.has(p.role),
      "Enter a name and a valid role. Reassign profiles before removing a role.",
    );
    check(
      ["Current", "Completed"].includes(p.status),
      "Select an internship status.",
    );
    check(!p.start || dateOK(p.start), "Invalid start date.");
    check(!p.end || (dateOK(p.end) && p.end >= p.start), "Check the end date.");
    if (p.status === "Completed")
      check(
        p.start && p.end && Date.parse(p.end) <= Date.now(),
        "Completed internships need verified start and end dates in the past.",
      );
    if (p.approved)
      check(
        p.photo.url &&
          p.consent &&
          p.start &&
          Date.parse(p.start) <= Date.now() &&
          p.duration &&
          p.skills.length,
        "Approval requires permission, photo, verified start date, duration and skills.",
      );
    return p;
  });
  const data = { roles, people };
  if (body.briefs !== undefined) {
    const ids = new Set();
    check(
      Array.isArray(body.briefs) && body.briefs.length <= 200,
      "Invalid project list.",
    );
    data.briefs = body.briefs.map((r) => {
      const entry = {
        ...common(r, ids),
        title: str(r.title),
        summary: str(r.summary, 3000),
        deliverable: str(r.deliverable, 1800),
        image: media(r.image),
        role: str(r.role, 80),
        visible: r.visible === true,
      };
      check(
        entry.title &&
          entry.summary &&
          (!entry.role || roleIds.has(entry.role)),
        "Enter a title and brief. Unlink projects before removing an opportunity.",
      );
      return entry;
    });
  }
  if (body.design !== undefined)
    data.design = Object.fromEntries(
      "hero accent intro why roles people learn path briefs stories faq apply"
        .split(" ")
        .map((key) => [key, str(body.design?.[key], 350)]),
    );
  return data;
}
export function published({ roles, people, briefs, design }) {
  return {
    roles,
    design: design || {},
    briefs: (briefs ?? initial(roles)).filter((b) => b.visible === true),
    people: people
      .filter(
        (p) => p.approved === true && p.visible === true && p.consent === true,
      )
      .map((p) => ({
        id: p.id,
        name: p.name,
        photo: p.photo.url,
        role: p.role,
        status: p.status,
        duration: p.duration,
        start: p.start,
        end: p.status === "Completed" ? p.end : "",
        skills: p.skills,
        journey: p.journey || "",
        project: p.project,
        feedback: p.shareFeedback === true ? p.feedback : "",
        linkedin: p.shareLinkedin === true ? p.linkedin : "",
      })),
  };
}
routes.get("/internships", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store").json(published(await load()));
  } catch (e) {
    next(e);
  }
});
routes.get("/admin/internships", requireAdmin, async (req, res, next) => {
  try {
    const doc = await load();
    const data = doc.toObject?.() ?? doc;
    res
      .set("Cache-Control", "no-store")
      .json({ ...data, briefs: data.briefs ?? initial(data.roles) });
  } catch (e) {
    next(e);
  }
});
routes.put("/admin/internships", requireAdmin, async (req, res, next) => {
  let data;
  const revision = req.body?.revision;
  try {
    check(
      Number.isSafeInteger(revision) && revision >= 0,
      "Reload the directory.",
    );
    data = clean(req.body);
  } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  const conflict = () =>
    res.status(409).json({
      message: "Another admin updated this directory. Reload before editing.",
    });
  try {
    const doc = await Directory.findOneAndUpdate(
      { _id: "main", revision },
      { $set: data, $inc: { revision: 1 } },
      { upsert: revision === 0, new: true },
    );
    if (!doc) return conflict();
    res.json(doc);
  } catch (e) {
    if (e.code === 11000) return conflict();
    next(e);
  }
});
export default routes;
