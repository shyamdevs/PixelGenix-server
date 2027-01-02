import mongoose from "mongoose";
const { Schema, model } = mongoose;
export const Video = model("Video", new Schema({ title: String, language: String, description: String, tags: [String], poster: String,
  category: { type: String, enum: ["it", "non-it"] }, access: { type: String, enum: ["free", "paid"] },
  price: Number, accessDays: Number, publicId: String, format: String, menuId: String }));
export const ClassMenu = model("ClassMenu", new Schema({ label: String, order: { type: Number, default: 0 } }));
export const Course = model("Course", new Schema({ name: String,
  category: { type: String, enum: ["it", "non-it"] }, languages: [String], page: Schema.Types.Mixed }));
export const Student = model("Student", new Schema({ email: { type: String, unique: true }, hash: String, authVersion: String,
  name: String, avatarId: String, photo: String, phone: String, city: String, bio: String, website: String, gender: String,
  blocked: Boolean, deletedAt: Date, deleteReason: String }));
export const Purchase = model("Purchase", new Schema({ student: String, video: String, days: Number,
  orderId: { type: String, unique: true }, paymentId: String, paidAt: Date, eventId: String, paid: Boolean, expiresAt: Date, amount: Number }));
// Email codes for new sign-ups. One row per email; MongoDB removes it by itself once expiresAt has passed.
const pending = new Schema({ email: { type: String, unique: true }, codeHash: String, attempts: { type: Number, default: 0 },
  lastSentAt: Date, expiresAt: { type: Date, index: { expires: 0 } } });
export const PendingSignup = model("PendingSignup", pending);

// Same shape, for "forgot password" codes.
export const PendingReset = model("PendingReset", pending.clone());

// Saved AI chats of signed-in users (guests are never stored). Kept until the user deletes it.
export const ChatHistory = model("ChatHistory", new Schema({ student: { type: String, unique: true },
  messages: [{ _id: false, id: String, role: String, text: String }] }, { timestamps: true }));

// Template plans bought through Razorpay. A plan is "active" while paid and before expiresAt.
export const TemplateSub = model("TemplateSub", new Schema({ student: String, planId: String, planName: String, amount: Number,
  orderId: { type: String, unique: true }, paymentId: String, paidAt: Date, eventId: String, paid: Boolean, days: { type: Number, default: 30 }, downloadLimit: { type: Number, default: 0 },
  startsAt: Date, expiresAt: Date, claimRevision: Number }));

// Templates a student has taken with a plan: they are listed in Profile > Templates, in one folder per template menu (e.g. "Static").
const own = new Schema({ student: String, templateId: String, title: String, image: String, menuId: String, menuLabel: String, sub: String }, { timestamps: true });
own.index({ sub: 1 });
own.index({ student: 1, templateId: 1 }, { unique: true });
export const TemplateOwn = model("TemplateOwn", own);

// A class video the student saved for offline watching (written by GET /api/learn/offline/:id). Lets the assistant say which classes they downloaded.
export const ClassDownload = model("ClassDownload", new Schema({ student: String, video: String, count: { type: Number, default: 0 }, last: Date }).index({ student: 1, video: 1 }, { unique: true }));


