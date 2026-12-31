export const details = {
  reg: "Student reg. no.",
  name: "Intern name",
  father: "Father’s name",
  college: "College / University",
  roll: "College roll no.",
  course: "Course & semester",
  year: "Academic year",
  start: "Internship from",
  end: "Internship to",
  domain: "Department / Domain",
};
export const notes = {
  summary: "Work summary",
  extra: "Additional work / contributions",
  strengths: "Strengths",
  improve: "Areas of improvement",
  remarks: "Remarks",
};
export const grades = {
  overall: "Overall performance",
  recommend: "Recommendation",
};
export const signature = {
  statement: "Declaration statement",
  signer: "Authorized signatory name",
  designation: "Designation",
  issued: "Issue date",
};
export const criteria = [
  "Technical knowledge",
  "Learning ability",
  "Communication",
  "Teamwork",
  "Problem solving",
  "Punctuality",
  "Work quality",
  "Responsibility",
];
export const scale = [
  "Excellent",
  "Very Good",
  "Good",
  "Average",
  "Needs Improvement",
];
export const recommendations = [
  "Highly Recommended",
  "Recommended",
  "Recommended with Reservations",
  "Not Recommended",
];
export const dates = ["start", "end", "issued"];
export const optional = ["extra", "remarks"];
export const limits = {
  name: 90,
  domain: 110,
  statement: 350,
  signer: 80,
  designation: 80,
  reg: 40,
};
export const limit = (k) => limits[k] || (k in notes ? 4000 : 160);
export const registration = (v) =>
  typeof v === "string" ? v.replace(/\s/g, "-") : "";
export function registrationInput(e) {
  const el = e.currentTarget,
    next = registration(el.value);
  if (next !== el.value) {
    const { selectionStart: a, selectionEnd: b } = el;
    el.value = next;
    if (a !== null) el.setSelectionRange(a, b);
  }
}
export const normalize = (v) =>
  typeof v === "string" ? v.trim().toUpperCase() : "";
export function validate(v, step) {
  if (step === 1)
    return Array.isArray(v.ratings) &&
      v.ratings.length === 8 &&
      criteria.every((_, i) => scale.includes(v.ratings[i]))
      ? ""
      : "Rate all eight criteria.";
  for (const [k, label] of Object.entries(
    step === 0 ? details : { ...notes, ...grades, ...signature },
  )) {
    const x = v[k];
    if (
      typeof x !== "string" ||
      (!optional.includes(k) && !x.trim()) ||
      x.length > limit(k)
    )
      return "Check " + label + ".";
    if (
      dates.includes(k) &&
      (!/^\d{4}-\d\d-\d\d$/.test(x) ||
        !Number.isFinite(Date.parse(x)) ||
        new Date(x).toISOString().slice(0, 10) !== x)
    )
      return "Check " + label + ".";
  }
  if (step === 0) {
    if (!/^[A-Za-z0-9][A-Za-z0-9./_-]{2,39}$/.test(registration(v.reg)))
      return "Use 3–40 letters, digits, dots, slashes, underscores or hyphens for registration.";
    if (v.start > v.end) return "End date must follow the start date.";
  } else {
    if (!scale.includes(v.overall) || !recommendations.includes(v.recommend))
      return "Select both grades.";
    if (
      v.issued < v.end ||
      v.issued > new Date(Date.now() + 19800000).toISOString().slice(0, 10)
    )
      return "Issue date must be on or after completion and cannot be in the future.";
  }
  return "";
}
