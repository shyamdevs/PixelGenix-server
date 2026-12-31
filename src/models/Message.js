import mongoose from "mongoose";

const answerSchema = new mongoose.Schema({
  label: { type: String, default: "", maxlength: 120 },
  value: { type: String, default: "", maxlength: 5000 },
}, { _id: false });

/** One submission from a Design Studio form block, a popup form or a code-built contact form. */
const messageSchema = new mongoose.Schema({
  channel: { type: String, enum: ["popup", "form", "contact"], default: "form" },
  formName: { type: String, default: "", maxlength: 120 },
  popupName: { type: String, default: "", maxlength: 120 },
  pagePath: { type: String, default: "", maxlength: 300 },
  name: { type: String, default: "", maxlength: 160 },
  email: { type: String, default: "", maxlength: 200 },
  phone: { type: String, default: "", maxlength: 60 },
  answers: { type: [answerSchema], default: [] },
  trashUntil: Date,
  trashBatch: String,
  read: { type: Boolean, default: false },
  ip: { type: String, default: "", maxlength: 80 },
}, { collection: "messages", timestamps: true, versionKey: false });
messageSchema.index({ trashUntil: 1 }, { expireAfterSeconds: 0 });
messageSchema.index({ createdAt: -1 });
messageSchema.index({ read: 1, createdAt: -1 });

export default mongoose.models.Message || mongoose.model("Message", messageSchema);
