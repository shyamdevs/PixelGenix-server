// Demo data for the Courses page: 10 IT courses, 10 Non-IT courses, 10 class menus and 10 classes.
//
//   preview only (no database needed):   node scripts/seed-demo-courses.mjs
//   add the demo data to MongoDB:        node scripts/seed-demo-courses.mjs --apply
//   remove ONLY the demo data again:     node scripts/seed-demo-courses.mjs --remove
//
// Uses MONGODB_URI from server/.env, or pass a connection string as the first argument:
//   node scripts/seed-demo-courses.mjs "mongodb+srv://USER:PASS@cluster.mongodb.net/pixelgenix" --apply
// Running --apply twice does not create duplicates. Demo classes have NO uploaded video file yet: open one in
// Admin > Courses > Classes > Edit and upload a real video to make it playable.
import "dotenv/config";
import mongoose from "mongoose";
import { ClassMenu, Course, Video } from "../src/models/learning.js";

const args = process.argv.slice(2);
const uri = args.find(a => !a.startsWith("--")) || process.env.MONGODB_URI;
const mode = args.includes("--remove") ? "remove" : args.includes("--apply") ? "apply" : "preview";

const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const art = (text, a, b, w = 640, h = 360) => `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.86}" cy="${h * 0.18}" r="${h * 0.3}" fill="#fff" opacity=".1"/><circle cx="${w * 0.1}" cy="${h * 0.95}" r="${h * 0.35}" fill="#fff" opacity=".08"/><text x="50%" y="52%" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="${Math.round(h * 0.11)}" fill="#fff">${esc(text)}</text></svg>`)}`;
const PALETTE = [["#0b3d91", "#1ea7e1"], ["#5b2a86", "#d1478b"], ["#0f766e", "#34d399"], ["#b45309", "#f59e0b"], ["#1e3a8a", "#6366f1"], ["#9f1239", "#fb7185"], ["#14532d", "#84cc16"], ["#312e81", "#38bdf8"], ["#7c2d12", "#fb923c"], ["#134e4a", "#2dd4bf"]];

// [name, subtitle, 3 points, skills, duration, fee]
const IT = [
  ["Full Stack Web Development", "Web Developer Specialist Course with Placement Assistance", ["8 job-ready skills", "Industry certificate", "Live classes + projects"], ["HTML", "CSS", "JS", "React", "Node.js", "MongoDB"], "6 months", 24999],
  ["Python Programming", "Python from zero to real projects", ["Beginner friendly", "50+ coding exercises", "Certificate included"], ["Python", "OOP", "Pandas", "Flask"], "3 months", 9999],
  ["Data Science with Python", "Data analysis, visualisation and ML basics", ["Real datasets", "Hands-on capstone", "Placement support"], ["Python", "NumPy", "Pandas", "SQL", "Power BI"], "5 months", 19999],
  ["Machine Learning & AI", "Build and deploy intelligent applications", ["Supervised + deep learning", "5 mini projects", "Certificate"], ["scikit-learn", "TensorFlow", "Python"], "6 months", 27999],
  ["Cyber Security & Ethical Hacking", "Learn to protect systems and networks", ["Practical labs", "Network security", "Certificate"], ["Kali Linux", "Nmap", "Wireshark", "OWASP"], "4 months", 17999],
  ["Cloud Computing with AWS", "Cloud fundamentals to AWS associate level", ["Hands-on AWS labs", "Exam preparation", "Placement support"], ["AWS", "EC2", "S3", "IAM"], "3 months", 14999],
  ["DevOps Engineering", "CI/CD, containers and automation", ["Docker + Kubernetes", "Pipeline projects", "Certificate"], ["Git", "Docker", "Jenkins", "Kubernetes"], "4 months", 18999],
  ["Android App Development", "Build Android apps with Kotlin and Flutter", ["2 published-style apps", "UI + API integration", "Certificate"], ["Kotlin", "Flutter", "Firebase"], "4 months", 15999],
  ["UI/UX Design", "Design apps and websites people love", ["Figma from scratch", "Portfolio of 4 projects", "Certificate"], ["Figma", "Wireframing", "Prototyping"], "3 months", 12999],
  ["Software Testing (Manual + Automation)", "QA skills companies hire for", ["Test cases + bug reports", "Selenium automation", "Placement support"], ["Selenium", "JIRA", "SQL", "Postman"], "3 months", 11999],
];
const NON_IT = [
  ["Spoken English", "Speak English fluently and confidently", ["Daily speaking practice", "Grammar made simple", "Certificate"], ["Grammar", "Fluency", "Vocabulary"], "3 months", 4999],
  ["Personality Development", "Build confidence and presence", ["Body language", "Group discussion", "Certificate"], ["Confidence", "Etiquette"], "2 months", 3999],
  ["Tally Prime with GST", "Accounting skills for a finance job", ["Real company entries", "GST returns", "Certificate"], ["Tally", "GST", "Excel"], "3 months", 6999],
  ["Banking Exam Preparation", "Prepare for IBPS and SBI exams", ["Mock tests", "Quant + reasoning", "Doubt sessions"], ["Quant", "Reasoning", "English"], "6 months", 8999],
  ["HR Management", "People, payroll and hiring basics", ["Recruitment process", "Payroll basics", "Certificate"], ["Recruitment", "Payroll", "Excel"], "3 months", 9999],
  ["Stock Market Basics", "Understand markets before you invest", ["Technical + fundamental", "Risk management", "Certificate"], ["Charts", "Fundamentals"], "2 months", 5999],
  ["Content Writing", "Write blogs, ads and web copy", ["Hands-on assignments", "SEO writing basics", "Certificate"], ["Copywriting", "SEO", "Editing"], "2 months", 5499],
  ["Public Speaking", "Speak on stage without fear", ["Speech practice", "Storytelling", "Certificate"], ["Speaking", "Storytelling"], "1 month", 2999],
  ["Business Communication", "Emails, meetings and presentations", ["Professional writing", "Presentation skills", "Certificate"], ["Email", "Presentations"], "2 months", 4499],
  ["Interview Skills & Soft Skills", "Crack interviews and get hired", ["Mock interviews", "Resume building", "Certificate"], ["Resume", "HR round", "Etiquette"], "1 month", 3499],
];
const MENUS = ["Web Development", "Python", "Data Science", "Cyber Security", "Cloud & DevOps", "Mobile Apps", "Spoken English", "Soft Skills", "Accounting", "Interview Prep"];
// [menu index, title, language, description, access, price, days]
const CLASSES = [
  [0, "HTML Basics - Class 1", "Hindi", "Tags, elements and building your first web page.", "free"],
  [1, "Python Variables and Data Types - Class 1", "Hindi", "Start Python: variables, numbers, strings and lists.", "free"],
  [2, "Introduction to Data Analysis", "English", "What data analysis is and how Pandas helps.", "free"],
  [3, "Cyber Security Basics", "Hindi", "Threats, attacks and how to stay safe online.", "free"],
  [4, "Getting Started with AWS", "English", "Create an AWS account and launch your first server.", "paid", 499, 30],
  [5, "Flutter First App", "Hindi", "Install Flutter and build a simple counter app.", "free"],
  [6, "Spoken English - Daily Conversations", "Hindi", "Common sentences for everyday conversations.", "free"],
  [7, "Confidence and Body Language", "Hindi", "Simple habits that make you look and feel confident.", "free"],
  [8, "Tally Prime Company Creation", "Hindi", "Create a company and set up ledgers step by step.", "paid", 299, 30],
  [9, "Resume Building Workshop", "English", "Write a one-page resume recruiters actually read.", "paid", 199, 15],
];

const courseDoc = (category, row, i) => {
  const [name, subtitle, points, tools, duration, fee] = row;
  const [a, b] = PALETTE[(i + (category === "it" ? 0 : 5)) % PALETTE.length];
  return { name, category, languages: ["Hindi", "English"], page: {
    demo: true, image: art(name, a, b, 640, 320), badge: i === 9 ? "NEW" : "", subtitle, points,
    tools: tools.map(t => ({ name: t })), more: "& more", cardButton: "Know more",
    tags: ["Live classes", "Certificate"], highlight: `Learn ${name}`, duration: `${duration} | Live classes`, fee: String(fee),
    batches: ["Weekday batch: 7:00 AM", "Weekend batch: 10:00 AM"], refund: "100% refund within the first 3 days.", button: "Enroll now",
    reviewHeading: "What our students say", reviews: [], certHeading: "Certificates", certificates: [],
    curriculumNote: "A practical, step-by-step syllabus.", stats: [`${duration} of learning`, "Hands-on projects"],
    curriculum: [{ title: "Foundations", modules: ["Introduction", "Core concepts", "Practice session"], project: "Mini project", projectInfo: "Apply the basics in a small project." },
      { title: "Advanced topics", modules: ["Real-world scenarios", "Best practices", "Revision"], project: "Capstone project", projectInfo: "Build a complete project from scratch." }],
    faqs: [{ q: "Do I need any experience?", a: "No. The course starts from the basics." }, { q: "Will I get a certificate?", a: "Yes, after you complete the course." }],
  } };
};

const courses = [...IT.map((r, i) => courseDoc("it", r, i)), ...NON_IT.map((r, i) => courseDoc("non-it", r, i))];
const classDoc = ([m, title, language, description, access, price, accessDays], i) => ({
  title, language, description, tags: ["demo", MENUS[m]], poster: art(title.replace(/ - Class 1/, ""), ...PALETTE[i % PALETTE.length]),
  access, ...(access === "paid" ? { price, accessDays } : {}), _menuIndex: m });

function check() {
  const bad = [...courses.map(c => new Course(c)), ...CLASSES.map(c => { const { _menuIndex, ...d } = classDoc(c, 0); return new Video(d); }), ...MENUS.map(label => new ClassMenu({ label }))].map(d => d.validateSync()).filter(Boolean);
  if (bad.length) throw new Error(`Invalid demo data: ${bad[0].message}`);
}

if (mode === "preview") {
  check();
  console.log(`Preview only - nothing was written.\n\nIT courses (${IT.length}):\n  ${IT.map(r => r[0]).join("\n  ")}\n\nNon-IT courses (${NON_IT.length}):\n  ${NON_IT.map(r => r[0]).join("\n  ")}\n\nClass menus (${MENUS.length}):\n  ${MENUS.join("\n  ")}\n\nClasses (${CLASSES.length}):\n  ${CLASSES.map(c => `${c[1]}  [${MENUS[c[0]]}, ${c[4]}]`).join("\n  ")}\n\nRun again with --apply to add them, or --remove to delete them later.`);
  process.exit(0);
}
if (!uri) { console.error("MONGODB_URI is missing. Add it to server/.env or pass it as the first argument."); process.exit(1); }
await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
console.log(`Connected: ${mongoose.connection.name}`);
if (mode === "remove") {
  const v = await Video.deleteMany({ tags: "demo" });
  const c = await Course.deleteMany({ "page.demo": true });
  let m = 0;
  for (const label of MENUS) { const menu = await ClassMenu.findOne({ label }); if (menu && !(await Video.exists({ menuId: String(menu._id) }))) { await menu.deleteOne(); m++; } }
  console.log(`Removed ${c.deletedCount} demo courses, ${v.deletedCount} demo classes and ${m} empty demo menus.`);
} else {
  check();
  let addedCourses = 0, addedMenus = 0, addedClasses = 0;
  for (const c of courses) if (!(await Course.exists({ name: c.name, category: c.category }))) { await Course.create(c); addedCourses++; }
  const last = await ClassMenu.findOne().sort({ order: -1 }).lean();
  let order = (last?.order ?? -1) + 1;
  const ids = [];
  for (const label of MENUS) {
    let menu = await ClassMenu.findOne({ label });
    if (!menu) { menu = await ClassMenu.create({ label, order: order++ }); addedMenus++; }
    ids.push(String(menu._id));
  }
  for (const [i, row] of CLASSES.entries()) {
    const { _menuIndex, ...d } = classDoc(row, i);
    if (!(await Video.exists({ title: d.title, menuId: ids[_menuIndex] }))) { await Video.create({ ...d, menuId: ids[_menuIndex] }); addedClasses++; }
  }
  console.log(`Added ${addedCourses} courses, ${addedMenus} class menus and ${addedClasses} classes (existing ones were skipped).`);
}
await mongoose.disconnect();