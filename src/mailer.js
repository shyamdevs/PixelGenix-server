import nodemailer from "nodemailer";

// Sends the sign-up verification code. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (and optionally MAIL_FROM) in .env.
// Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=you@gmail.com, SMTP_PASS=<a Google "App password">.
export const mailReady = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

let transport;
const getTransport = () => (transport ||= nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 465),
  secure: Number(process.env.SMTP_PORT || 465) === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
}));

export async function sendVerificationCode(to, code, purpose = "signup") {
  const line = purpose === "email" ? "Use this code to confirm your new email address." : purpose === "reset" ? "Use this code to reset your password." : "Verify your email to finish creating your account.";
  const digits = code.split("").map(d => `<td style="width:42px;height:52px;text-align:center;font:800 26px/52px Arial,sans-serif;color:#0B3D91;background:#E8F6FF;border-radius:10px">${d}</td>`).join('<td style="width:6px"></td>');
  await getTransport().sendMail({
    from: process.env.MAIL_FROM || `PIXELGenix IT Solutions <${process.env.SMTP_USER}>`,
    to,
    subject: `${code} is your PIXELGenix verification code`,
    text: `Your PIXELGenix verification code is ${code}. It expires in 10 minutes. If you did not ask for it, ignore this email.`,
    html: `<div style="max-width:460px;margin:auto;padding:28px;font-family:Arial,sans-serif;color:#172033;border:1px solid #DCEAF5;border-radius:16px">
      <h2 style="margin:0 0 6px;color:#19166B">PIXEL<span style="color:#00C9DF">Gen</span>ix</h2>
      <p style="margin:0 0 18px;color:#64748B;font-size:14px">${line}</p>
      <table role="presentation" style="margin:0 0 18px"><tr>${digits}</tr></table>
      <p style="margin:0;font-size:13px;color:#64748B">This code expires in 10 minutes. If you did not ask for it, you can ignore this email.</p></div>`,
  });
}

// Tells a user that the admin recovered their deleted account.
export async function sendAccountRecovered(to, name = "") {
  const site = (process.env.CLIENT_URL || process.env.FRONTEND_URL || "").replace(/\/$/, "");
  await getTransport().sendMail({
    from: process.env.MAIL_FROM || `PIXELGenix IT Solutions <${process.env.SMTP_USER}>`,
    to,
    subject: "Your PIXELGenix account has been recovered",
    text: `Hi ${name || "there"}, your PIXELGenix account has been recovered. You can log in now${site ? `: ${site}/account` : "."}`,
    html: `<div style="max-width:460px;margin:auto;padding:28px;font-family:Arial,sans-serif;color:#172033;border:1px solid #DCEAF5;border-radius:16px">
      <h2 style="margin:0 0 6px;color:#19166B">PIXEL<span style="color:#00C9DF">Gen</span>ix</h2>
      <p style="margin:0 0 14px;font-size:15px">Hi ${String(name || "there").replace(/[<>&"]/g, "")},</p>
      <p style="margin:0 0 18px;font-size:15px">Good news: your account has been recovered and you can log in now.</p>
      ${site ? `<p style="margin:0"><a href="${site}/account" style="display:inline-block;padding:12px 22px;background:#0B3D91;color:#fff;text-decoration:none;border-radius:10px;font-weight:700">Log in</a></p>` : ""}</div>`,
  });
}

export async function sendAdminAlert(to,text){
 return getTransport().sendMail({from:process.env.MAIL_FROM||process.env.SMTP_USER,to,subject:"PixelGenix admin security notification",text})
}
