import { TemplateOwn, TemplateSub } from "./models/learning.js";

export function claimTemplate(student, item) {
  return TemplateSub.db.transaction(
    async (session) => {
      // Write first so concurrent claims for the same plan conflict and retry
      // with a fresh snapshot, even when they target different templates.
      const sub = await TemplateSub.findOneAndUpdate(
        { student, paid: true, expiresAt: { $gt: new Date() } },
        { $inc: { claimRevision: 1 } },
        { sort: { startsAt: -1, _id: -1 }, new: true, session },
      );
      if (!sub) return { code: "NO_PLAN" };

      const key = { student, templateId: item.templateId };
      if (await TemplateOwn.exists(key).session(session))
        return { sub, added: false };

      // Existing ownership rows remain the source of truth, including older plans.
      const plan = { sub: String(sub._id) };
      if (sub.downloadLimit > 0) {
        const used = await TemplateOwn.countDocuments(plan).session(session);
        if (used >= sub.downloadLimit) return { code: "LIMIT", sub };
      }
      await TemplateOwn.create([{ ...item, ...key, ...plan }], { session });
      return { sub, added: true };
    },
    { readPreference: "primary", writeConcern: { w: "majority" } },
  );
}
