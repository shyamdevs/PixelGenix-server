import mongoose from "mongoose";
const { Schema, model } = mongoose;
export const Video = model("Video", new Schema({ title: String, language: String, description: String, tags: [String], poster: String,
  category: { type: String, enum: ["it", "non-it"] }, access: { type: String, enum: ["free", "paid"] },
  price: Number, accessDays: Number, publicId: String, format: String, menuId: String }));
export const ClassMenu = model("ClassMenu", new Schema({ label: String, order: { type: Number, default: 0 } }));
export const Course = model("Course", new Schema({ name: String,
  category: { type: String, enum: ["it", "non-it"] }, languages: [String], page: Schema.Types.Mixed }));
export const Student = model("Student", new Schema({ email: { type: String, unique: true }, hash: String,
  name: String, avatarId: String, photo: String, phone: String, city: String, bio: String, website: String, gender: String,
  blocked: Boolean, deletedAt: Date, deleteReason: String }));
export const Purchase = model("Purchase", new Schema({ student: String, video: String,
  orderId: { type: String, unique: true }, paid: Boolean, expiresAt: Date, amount: Number }));
// Email codes for new sign-ups. One row per email; MongoDB removes it by itself once expiresAt has passed.
const pending = new Schema({ email: { type: String, unique: true }, codeHash: String, attempts: { type: Number, default: 0 },
  lastSentAt: Date, expiresAt: { type: Date, index: { expires: 0 } } });
export const PendingSignup = model("PendingSignup", pending);

// Same shape, for "forgot password" codes.
export const PendingReset = model("PendingReset", pending.clone());

// Saved AI chats of signed-in users (guests are never stored). Kept until the user deletes it.
export const ChatHistory = model("ChatHistory", new Schema({ student: { type: String, unique: true },
  messages: [{ _id: false, id: String, role: String, text: String }] }, { timestamps: true }));
