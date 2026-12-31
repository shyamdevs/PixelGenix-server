// Generated entries belong to the source editor. Never feed them back into the manual editor.
const prefix = "pg-linked:";
const list = (x) => (Array.isArray(x) ? x : []);
const str = (s, n = 2000) =>
  typeof s === "string" ? s.trim().slice(0, n) : "";
const key = (s) =>
  str(s)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const allowed = (x) =>
  x &&
  x.enabled !== false &&
  x.published !== false &&
  x.visible !== false &&
  x.showOnWebsite !== false &&
  x.approved !== false &&
  x.status !== "draft";
const link = (s) =>
  /^(https?:\/\/[^/]|\/(?!\/))/i.test(str(s)) && !/[\\\s]/.test(str(s))
    ? str(s)
    : "";
export const isArchive = (p) =>
  [p?.id, p?.slug, p?.label].some((s) => /^(our)?projects?$/.test(key(s)));
const manual = (x) => x && !String(x.id).startsWith(prefix);
const aliases = [
  [
    "Website Development",
    "Website",
    "Web Development",
    "Websites",
    "Web Dev",
    "Website Dev",
    "Web Development & Design",
    "Website Development & Design",
  ],
  [
    "Mobile App Development",
    "App Development",
    "Mobile Apps",
    "Mobile Application Development",
  ],
  ["Software Programming", "Software Development", "Software"],
  ["Graphic Designing", "Graphic Design", "Graphics Design"],
  ["Digital Marketing", "Digital Market"],
  ["Data Science & Analytics", "Data Analytics", "Data Science and Analytics"],
  [
    "Cybersecurity & Networking",
    "Cyber Security and Networking",
    "Cybersecurity",
  ],
  ["UI/UX Design", "UI/UX", "UI/UX Designing"],
  ["CRM Development", "CRM"],
];
const groups = new Map(
  aliases.flatMap((names) => names.map((name) => [key(name), names[0]])),
);
const group = (s) => groups.get(key(s)) || str(s, 80);
const fields = [
  "webProjects",
  "featuredProjects",
  "projects",
  "appProjects",
  "gdPortfolio",
  "cutPortfolio",
  "swProjects",
  "crmProjects",
  "dsCases",
  "shieldProjects",
  "projectItems",
  "gallery",
];
function convert(r, field, folder, id) {
  const web = field === "webProjects" || field === "featuredProjects";
  const media = [];
  for (const m of [
    r.image,
    ...list(r.gallery),
    ...(Array.isArray(r.media) ? r.media : [r.media]),
    r.video,
  ]) {
    const url = link(typeof m === "string" ? m : m?.url);
    if (url && !media.some((a) => a.url === url))
      media.push({
        url,
        kind: m === r.video || m?.kind === "video" ? "video" : "image",
        source: m?.source === "upload" ? "upload" : "url",
      });
  }
  const type = web
    ? { static: "Static", dynamic: "Dynamic", ecommerce: "E-commerce" }[
        r.type
      ] || ""
    : "";
  const category =
    field === "gallery"
      ? folder.label
      : str(r.category, 80) || type || folder.label;
  const extra = [r.study, r.solution, r.features, r.result]
    .map((s) => str(s))
    .filter(Boolean);
  const detail =
    str(r.longDescription, 3000) ||
    str(r.description, 3000) ||
    str(r.body, 3000);
  const tags = [
    ...new Set(
      [...list(r.tags), ...str(r.tech).split(/[,|•]/), type]
        .map((t) => str(t, 40))
        .filter(Boolean),
    ),
  ];
  return {
    id,
    menuId: folder.id,
    title: str(r.title, 140),
    client: str(r.client, 120),
    year: str(r.year, 20),
    category,
    tags,
    summary: str(r.summary || r.shortInfo, 500) || str(detail, 180),
    description: [detail, ...extra].filter(Boolean).join("\n\n").slice(0, 3000),
    media,
    liveUrl: link(r.liveUrl || r.link || r.url).slice(0, 1000),
    featured: !!r.featured || field === "featuredProjects" || field === "home",
    metrics: list(r.metrics).map((m) => ({
      label: str(m.label, 80),
      value: str(m.value, 40),
    })),
  };
}
function build(content, pages, home) {
  const projectMenus = list(content.projectMenus).filter(manual);
  const projectItems = list(content.projectItems).filter(manual);
  const folders = new Map(projectMenus.map((m) => [key(group(m.label)), m]));
  const seen = new Map();
  function identities(p) {
    const base = p.menuId + "|";
    const url = str(p.liveUrl).replace(/\/$/, "");
    const cover = p.media?.[0]?.url;
    return [
      url && base + "url:" + url,
      !url && cover && base + "image:" + key(p.title) + "|" + cover,
      !url &&
        !cover &&
        base +
          "title:" +
          key(p.title) +
          "|" +
          key(p.client) +
          "|" +
          key(p.summary),
    ].filter(Boolean);
  }
  for (const p of projectItems) for (const k of identities(p)) seen.set(k, p);
  function add(r, field, label, source, index) {
    if (!allowed(r) || !str(r.title) || !manual(r)) return;
    if (field === "gallery" && r.category !== "projects") return;
    if (field === "shieldProjects" && r.approved !== true) return;
    const name = group(label) || "Other projects",
      slug = key(name) || encodeURIComponent(name).slice(0, 80);
    let folder = folders.get(slug);
    if (!folder) {
      folder = {
        id: prefix + "folder:" + slug,
        label: name,
        icon: "Folder",
        order: projectMenus.length + 1,
      };
      projectMenus.push(folder);
      folders.set(slug, folder);
    }
    const p = convert(
      r,
      field,
      folder,
      prefix + JSON.stringify([source, field, r.id || index]),
    );
    const keys = identities(p);
    const prev = keys.map((k) => seen.get(k)).find(Boolean);
    if (prev) {
      if (!manual(prev)) {
        prev.featured ||= p.featured;
        prev.description = prev.description || p.description;
        prev.liveUrl ||= p.liveUrl;
        prev.tags = [...new Set([...prev.tags, ...p.tags])];
        for (const m of p.media)
          if (!prev.media.some((old) => old.url === m.url)) prev.media.push(m);
      }
      return;
    }
    projectItems.push(p);
    for (const k of keys) seen.set(k, p);
  }
  for (const page of pages) {
    const c = page.pageContent || {};
    for (const person of list(c.freelancers).filter(allowed)) {
      if (
        !person.menuId ||
        !list(c.freelancerMenus).some((m) => m.id === person.menuId)
      )
        continue;
      list(person.projects).forEach((r, i) =>
        add(
          { ...r, client: person.name ? "By " + person.name : "" },
          "freelancer-" + person.id,
          page.label,
          page.id || page.slug,
          i,
        ),
      );
    }
    for (const [index, section] of list(c.sections).entries()) {
      if (
        !allowed(section) ||
        !/^(?:(?:our|selected|featured|latest|recent|client) )?(projects?|portfolio|case studies)$/i.test(
          str(section.name),
        )
      )
        continue;
      list(section.cards).forEach((card, i) => {
        const v = card?.values || {};
        add(
          {
            ...card,
            ...v,
            id: card?.id,
            title: v.title || card?.title,
            media: v.media?.url ? v.media : card?.media,
          },
          "section-" + index,
          page.label,
          page.id || page.slug,
          i,
        );
      });
    }
    for (const field of fields) {
      if (field === "featuredProjects" && c.featuredSettings?.enabled === false)
        continue;
      list(c[field]).forEach((r, i) =>
        add(r, field, page.label, page.id || page.slug, i),
      );
    }
  }
  list(home).forEach((r, i) => add(r, "home", r?.category, "home", i));
  return { ...content, projectMenus, projectItems };
}
export function archiveMenu(menu, home = []) {
  const sources = menu
    .filter(allowed)
    .flatMap((p) => [p, ...list(p.items).filter(allowed)])
    .filter((p) => !isArchive(p));
  return menu.map((p) =>
    isArchive(p)
      ? { ...p, pageContent: build(p.pageContent || {}, sources, home) }
      : p,
  );
}
export function stripLinked(menu) {
  return menu.map((p) =>
    !isArchive(p)
      ? p
      : {
          ...p,
          pageContent: {
            ...p.pageContent,
            projectMenus: list(p.pageContent?.projectMenus).filter(manual),
            projectItems: list(p.pageContent?.projectItems).filter(manual),
          },
        },
  );
}
