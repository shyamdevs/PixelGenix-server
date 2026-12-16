import mongoose from "mongoose";
const { Schema, model } = mongoose;
export const Video = model("Video", new Schema({ title: String, language: String, description: String, tags: [String], poster: String,
  category: { type: String, enum: ["it", "non-it"] }, access: { type: String, enum: ["free", "paid"] },
  price: Number, accessDays: Number, publicId: String, format: String, menuId: String }));
export const ClassMenu = model("ClassMenu", new Schema({ label: String, order: { type: Number, default: 0 } }));
export const Course = model("Course", new Schema({ name: String,
  category: { type: String, enum: ["it", "non-it"] }, languages: [String], page: Schema.Types.Mixed }));
export const Student = model("Student", new Schema({ email: { type: String, unique: true }, hash: String }));
export const Purchase = model("Purchase", new Schema({ student: String, video: String,
  orderId: { type: String, unique: true }, paid: Boolean, expiresAt: Date }));
