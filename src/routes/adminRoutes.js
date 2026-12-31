import { Router } from "express";
import { randomUUID } from "node:crypto";
import { homepageProjects } from "../homeRoutes.js";
import { archiveMenu, stripLinked, isArchive } from "../projectArchive.js";
import { readMenu, writeMenu } from "../store.js";
import { requireAdmin } from "../auth.js";
import { cleanDesign, cleanImport, cleanCodeSource } from "../design/index.js";
import { syncCodePages } from "../code-pages/sync.js";
const router = Router();
router.use(requireAdmin);
const GALLERY_CATEGORIES = ["awards", "trainee-interns", "events", "our-office", "projects"];
const types = ["text", "textarea", "number", "email", "url", "select", "checkbox", "media"];
const slugify = value => String(value || "page").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "page";
function safeUrl(value) {
  const text = String(value || "").trim();
  return /^https?:\/\//i.test(text) || text.startsWith("/uploads/") ? text : "";
}
const safeLink = value => {
  const text = String(value || "").trim();
  return /^https?:\/\//i.test(text) || (text.startsWith("/") && !text.startsWith("//")) ? text : "";
};
const cleanList = (value, max, len) => (Array.isArray(value) ? value : []).map(entry => String(entry || "").trim().slice(0, len)).filter(Boolean).slice(0, max);
const cleanMedia = value => ({
  kind: value?.kind === "video" ? "video" : value?.kind === "audio" ? "audio" : "image",
  source: value?.source === "upload" ? "upload" : "url", url: safeUrl(value?.url).slice(0, 2000),
});
/** One founder of the About page "Founder" slider. */
function cleanFounder(raw) {
  const f = raw && typeof raw === "object" ? raw : {};
  const num = (n, min, max, def) => { const v = Number(n); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def; };
  const href = String(f.buttonHref || "").trim();
  return {
    id: String(f.id || randomUUID()).slice(0, 120),
    heading: String(f.heading || "").trim().slice(0, 60),
    title: String(f.title || "").trim().slice(0, 120),
    cutout: f.cutout !== false,
    label: String(f.label || "").trim().slice(0, 60),
    name: String(f.name || "").trim().slice(0, 100),
    role: String(f.role || "").trim().slice(0, 100),
    bio: String(f.bio || "").trim().slice(0, 500),
    backText: String(f.backText || "").trim().slice(0, 40),
    backTextColor: /^#[0-9a-f]{6}$/i.test(String(f.backTextColor || "").trim()) ? String(f.backTextColor).trim() : "",
    backTextOpacity: num(f.backTextOpacity, 10, 100, 95),
    overlay: num(f.overlay, 0, 90, 35),
    bgImage: { ...cleanMedia(f.bgImage), kind: "image" },
    personImage: { ...cleanMedia(f.personImage), kind: "image" },
    buttonLabel: String(f.buttonLabel || "").trim().slice(0, 40),
    buttonHref: /^(https?:\/\/|mailto:|tel:)/i.test(href) || (href.startsWith("/") && !href.startsWith("//")) || href.startsWith("#") ? href.slice(0, 1000) : "",
  };
}
const dimension = value => /^(auto|\d{1,4}(px|%|vh|vw|rem))$/.test(String(value || "")) ? value : "auto";
function cleanField(field = {}) {
  field = field && typeof field === "object" ? field : {};
  const type = types.includes(field.type) ? field.type : "text";
  let value = field.value ?? (type === "checkbox" ? false : "");
  if (type === "media") value = cleanMedia(value);
  else if (type === "checkbox") value = Boolean(value);
  else if (type === "url") value = safeLink(value).slice(0, 1000);
  else value = String(value).slice(0, 5000);
  return {
    id: String(field.id || randomUUID()), key: String(field.key || "field").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60),
    label: String(field.label || "Field").slice(0, 100), type,
    placeholder: String(field.placeholder || "").slice(0, 180), helpText: String(field.helpText || "").slice(0, 300),
    required: Boolean(field.required), options: (Array.isArray(field.options) ? field.options : []).slice(0, 30).map(value => String(value).slice(0, 100)), value,
  };
}
function cleanValues(values = {}, definitions = []) {
  values = values && typeof values === "object" ? values : {};
  return Object.fromEntries(definitions.map(field => [field.key, field.type === "media"
    ? cleanMedia(values[field.key]) : field.type === "checkbox" ? Boolean(values[field.key])
      : field.type === "url" ? safeLink(values[field.key]).slice(0, 1000)
        : String(values[field.key] ?? "").slice(0, 5000)]));
}
function cleanSection(section = {}) {
  section = section && typeof section === "object" ? section : {};
  const fields = (Array.isArray(section.fields) ? section.fields : []).slice(0, 60).map(cleanField);
  const cardFields = (Array.isArray(section.cardFields) ? section.cardFields : []).slice(0, 30).map(cleanField);
  const cards = (Array.isArray(section.cards) ? section.cards : []).slice(0, 60).map(card => ({
    id: String(card.id || randomUUID()), values: cleanValues(card.values, cardFields),
  }));
  return {
    id: String(section.id || randomUUID()), name: String(section.name || "Untitled section").slice(0, 100),
    type: ["hero", "cards", "content", "custom"].includes(section.type) ? section.type : "custom",
    enabled: section.enabled !== false, columnsDesktop: Math.min(4, Math.max(1, Number(section.columnsDesktop) || 3)),
    columnsTablet: Math.min(3, Math.max(1, Number(section.columnsTablet) || 2)),
    columnsMobile: Math.min(2, Math.max(1, Number(section.columnsMobile) || 1)),
    mediaWidth: dimension(section.mediaWidth || "100%"), mediaHeight: dimension(section.mediaHeight || "auto"),
    objectFit: ["cover", "contain", "fill"].includes(section.objectFit) ? section.objectFit : "cover",
    fields, cardFields, cards,
  };
}
// Missing lists use the initial catalogue. An explicit [] clears the list.
function cleanAutomation(value) {
  const out = {};
  if(value.paradeData && typeof value.paradeData==="object"){
    out.paradeData={};
    for(const key of ["industries","directory","faq","process","goals","why","options"]){
      const rows=value.paradeData[key];
      if(!Array.isArray(rows))continue;
      const seen=new Set();
      out.paradeData[key]=rows.slice(0,250).flatMap(row=>{
        if(!row||typeof row.id!=="string"||!row.id||row.id.length>220||seen.has(row.id))return [];
        const card={id:row.id,enabled:row.enabled!==false};
        for(const field of ["title","heading","body","line","group","tags","icon","url"]){
          if(typeof row[field]==="string")card[field]=row[field].trim().slice(0,field==="body"?1500:220)
        }
        if(card.url&&!/^\/(?!\/)[\w/-]+$/.test(card.url))return [];
        if((key!=="directory"||card.url)&&(!card.title||!card.body))return [];
        seen.add(card.id);return [card]
      })
    }
  }
  if(value.paradeExpanded===true) out.paradeExpanded=true;
  if(value.paradeInitialized===true) out.paradeInitialized=true;
  if(value.forgeInitialized===true) out.forgeInitialized=true;
  for(const key of ["forgeModules","forgeIndustries","forgeFaq"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      return {id,title:str("title",100),description:str("description",600),channel:["Operations","Sales","Finance","Purchasing","People"].includes(row?.channel)?row.channel:"Operations"}
    }).filter(r=>r.title&&r.description);
  }
  if(value.apexInitialized===true) out.apexInitialized=true;
  for(const key of ["apexServices","apexPlatforms","apexFaq"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      return {id,title:str("title",100),description:str("description",600),channel:["Design","Art","Code","Levels","Online","Testing"].includes(row?.channel)?row.channel:"Design"}
    }).filter(r=>r.title&&r.description);
  }
  if(value.altitudeInitialized===true) out.altitudeInitialized=true;
  for(const key of ["altitudeServices","altitudeHosting","altitudeFaq"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      return {id,title:str("title",100),description:str("description",600),channel:["Cloud","Domain","Hosting","Email","Backup"].includes(row?.channel)?row.channel:"Cloud"}
    }).filter(r=>r.title&&r.description);
  }
  if(value.relayInitialized===true) out.relayInitialized=true;
  for(const key of ["relayServices","relayIndustries","relayFaq"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      return {id,title:str("title",100),description:str("description",600),channel:["IVR","WhatsApp","Voice","Reports"].includes(row?.channel)?row.channel:"IVR"}
    }).filter(r=>r.title&&r.description);
  }
  if(value.shieldInitialized===true) out.shieldInitialized=true;
  for(const key of ["shieldServices","shieldTools","shieldIndustries","shieldProjects"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      const image={...cleanMedia(row?.image),kind:"image"};
      const r={id,title:str("title",100),description:str("description",600),image};
      r.icon=str("icon",32);
      if(key==="shieldTools"||key==="shieldProjects"){r.category=str("category",75);r.approved=row?.approved===true}
      if(key==="shieldProjects"){r.solution=str("solution",900);r.tech=str("tech",260);r.before=str("before",360);r.after=str("after",360);r.result=str("result",420)}
      return r
    }).filter(r=>r.title&&(key==="shieldTools"?r.category&&r.image.url:r.description)&&(key!=="shieldProjects"||(r.category&&r.solution&&r.tech&&r.before&&r.after&&r.image.url&&r.result)));
  }
  if(value.crmInitialized===true) out.crmInitialized=true;
  for(const key of ["crmServices","crmFeatures","crmReports","crmIndustries","crmProjects"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      const image={...cleanMedia(row?.image),kind:"image"};
      const r={id,title:str("title",100),description:str("description",600),image};
      r.icon=str("icon",32); r.example=str("example",360);
      if(key==="crmReports"){r.values=str("values",150);r.trend=str("trend",125);r.team=str("team",350)}
      if(key==="crmProjects"){r.category=str("category",75);r.solution=str("solution",900);r.tech=str("tech",260);r.features=str("features",600);r.demo=!image.url&&["crm-insight","crm-desk"].includes(id);if(!r.demo)r.result=str("result",420)}
      return r
    }).filter(r=>r.title&&(key==="crmReports"?r.values&&r.trend&&r.team:r.description)&&(key!=="crmProjects"||(r.category&&r.features&&r.solution&&r.tech&&(r.image.url||r.demo))));
  }
  if(value.swInitialized===true) out.swInitialized=true;
  if(value.swStudioReady===true) out.swStudioReady=true;
  for(const key of ["swServices","swSolutions","swTools","swIndustries","swProjects"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      const image={...cleanMedia(row?.image),kind:"image"};
      const r={id,title:str("title",100),description:str("description",600),image};
      r.icon=str("icon",32);
      if(key==="swSolutions")r.steps=str("steps",320);
      if(key==="swProjects"||key==="swTools")r.category=str("category",75);
      if(key==="swProjects"){
r.features=str("features",600);r.tech=str("tech",260);r.result=str("result",420);
      }
      return r;
    }).filter(r=>r.title&&(key==="swTools"?r.category&&(r.image.url||/^lang-(python|java|javascript|csharp|cplusplus|php|reactjs|nextjs|html|css|nodejs|expressjs|django|laravel|mongodb|mysql|postgresql|kotlin|swift|flutter|git|github|docker|vscode)$/.test(r.id)):r.description)&&(key!=="swProjects"||(r.category&&r.features&&r.tech&&(r.image.url||["pg-motion","pg-studio"].includes(r.id)))));
  }
  if(value.dsInitialized===true) out.dsInitialized=true;
  for(const key of ["dsServices","dsTools","dsIndustries","dsCases"]){
    if(!Array.isArray(value[key]))continue;
    const seen=new Set();
    out[key]=value[key].slice(0,60).map(row=>{
      const str=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=str("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      const image={...cleanMedia(row?.image),kind:"image"};
      const r={id,title:str("title",100),description:str("description",600),image};
      if(key==="dsServices")r.chart=["Trend","Dashboard","Forecast","Distribution","Clusters","Pipeline"].includes(row?.chart)?row.chart:"Trend";
      if(key==="dsIndustries")r.heading=str("heading",140);
      if(key==="dsCases"||key==="dsTools")r.category=str("category",75);
      if(key==="dsCases"){
        r.solution=str("solution",1200);r.tech=str("tech",260);
        if(image.url)r.result=str("result",420);
        else if(["0","1","2"].includes(row?.example))r.example=row.example;
      }
      return r;
    }).filter(r=>r.title&&(key==="dsTools"?r.category&&(r.image.url||/^tool-(python|r|pandas|numpy|mysql|postgresql|mongodb|powerbi|tableau|scikitlearn|tensorflow|apachespark|aws|googlecloud|azure)$/.test(r.id)):r.description)&&(key!=="dsCases"||(r.category&&r.solution&&r.tech&&(r.image.url||r.example!=null))));
  }
  if(Array.isArray(value.appProjects)){
    const seen=new Set();
    out.appProjects = value.appProjects.slice(0,60).map(row=>{
      const text=(key,max)=>String(row?.[key]||"").trim().slice(0,max);
      let id=text("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      const image={...cleanMedia(row?.image),kind:"image"};
      const concept=!image.url && ["hike","pace","beat"].includes(row?.concept)?row.concept:"";
      return {id,title:text("title",80),category:text("category",50),description:text("description",360),tech:text("tech",240),study:text("study",3000),image,concept};
    }).filter(r=>r.title && r.category && r.description && r.tech && r.study && (r.image.url||r.concept));
  }
  const appIcons = new Set("Smartphone Layers3 PenTool Cloud ShieldCheck RefreshCw ShoppingBag Stethoscope GraduationCap Truck MapPin Building2".split(" "));
  for(const key of ["appServices","appIndustries","appTools","appFaq"]){
    if(!Array.isArray(value[key])) continue;
    const seen=new Set(), service=key==="appServices",industry=key==="appIndustries",faq=key==="appFaq";
    out[key]=value[key].slice(0,60).map(row=>{
      const text=(k,n)=>String(row?.[k]||"").trim().slice(0,n);
      let id=text("id",120);
      if(!/^[a-z0-9_-]+$/i.test(id)||seen.has(id))id=randomUUID();
      seen.add(id);
      const card={id,title:text("title",faq?180:key==="appTools"?55:30),description:text("description",faq?1200:key==="appTools"?120:360)};
      if(service||industry){
        card.icon=appIcons.has(row?.icon)?row.icon:"Smartphone";
        card.heading=text("heading",industry?45:80);
        if(service)card.color=/^#[0-9a-f]{6}$/i.test(row?.color)?row.color:"#1160df";
        else {card.action=text("action",25);card.result=text("result",75);}
      }
      if(key==="appTools")card.image={...cleanMedia(row?.image),kind:"image"};
      return card;
    }).filter(r=>r.title && r.description && (!(industry||service)||r.heading) && (!industry||(r.action&&r.result)) && (key!=="appTools"||r.image.url||/^tool-[0-7]$/.test(r.id)));
  }
  if (value.cutPair) {
    const before = {...cleanMedia(value.cutPair.before),kind:"video"};
    const after = {...cleanMedia(value.cutPair.after),kind:"video"};
    if (before.url && after.url && before.url !== after.url) out.cutPair = { before, after };
  }
  if (typeof value.gdUseArchive === "boolean") out.gdUseArchive = value.gdUseArchive;
  const categories = ["Branding","Social Media","Print Design","Packaging","Digital Creatives"];
  for (const key of ["aiServices", "aiTools", "aiIndustries","gdServices","gdIndustries","gdTools","gdPortfolio","cutServices","cutTools","cutPortfolio","cutIndustries"]) {
    if (!Array.isArray(value[key])) continue;
    const seen = new Set();
    out[key] = value[key].slice(0,60).map(row => {
      let id = String(row?.id || "").slice(0,120);
      if (!/^[a-z0-9_-]+$/i.test(id) || seen.has(id)) id = randomUUID();
      seen.add(id);
      return { id, ...(key==="cutPortfolio" ? {
        category:["Commercial","Social Media","Corporate","Cinematic","Motion Graphics"].includes(row?.category) ? row.category : "Commercial",
        video:{...cleanMedia(row?.video),kind:"video"},
      } : {}), ...(key==="gdPortfolio" ? {
        category:categories.includes(row?.category) ? row.category : categories[0],
        link:safeUrl(row?.link).slice(0,1000),
      } : {}), title: String(row?.title || "").trim().slice(0,100),
        description: String(row?.description || "").trim().slice(0,360),
        image: { ...cleanMedia(row?.image), kind: "image" } };
    }).filter(row => row.title && (key!=="cutPortfolio" || (row.video.url && row.image.url)));
  }
  return out;
}
function cleanPage(value = {}) {
  value = value && typeof value === "object" ? value : {};
  return {
    ...cleanAutomation(value),
    builderVersion: true, title: String(value.title || "").slice(0, 160), subtitle: String(value.subtitle || "").slice(0, 300),
    description: String(value.description || "").slice(0, 2000), body: String(value.body || "").slice(0, 18000),
    design: cleanDesign(value.design), codeSource: cleanCodeSource(value.codeSource),
    codeContributions: (Array.isArray(value.codeContributions) ? value.codeContributions : []).slice(0, 30).map(source => ({
      slug: slugify(source?.slug), file: String(source?.file || "").slice(0, 120), hash: String(source?.hash || "").slice(0, 40),
      sectionIds: (Array.isArray(source?.sectionIds) ? source.sectionIds : []).slice(0, 60).map(id => String(id).slice(0, 120)),
      popupIds: (Array.isArray(source?.popupIds) ? source.popupIds : []).slice(0, 30).map(id => String(id).slice(0, 120)),
    })).filter(source => source.slug && source.hash),
    importDesign: cleanImport(value.importDesign), heroMedia: cleanMedia(value.heroMedia), sections: (Array.isArray(value.sections) ? value.sections : []).slice(0, 30).map(cleanSection),
    cards: (Array.isArray(value.cards) ? value.cards : []).slice(0, 40).map(card => ({
      id: String(card.id || randomUUID()), title: String(card.title || "").slice(0, 140),
      shortInfo: String(card.shortInfo || "").slice(0, 240), description: String(card.description || "").slice(0, 1800),
      liveUrl: safeUrl(card.liveUrl).slice(0, 1000), media: cleanMedia(card.media),
    })),
    projects: (Array.isArray(value.projects) ? value.projects : []).map(project => ({
      id: String(project.id || randomUUID()).slice(0, 120),
      title: String(project.title || "Untitled project").trim().slice(0, 140),
      client: String(project.client || "").slice(0, 120),
      category: String(project.category || "Other").slice(0, 80),
      tags: (Array.isArray(project.tags) ? project.tags : []).slice(0, 10).map(tag => String(tag).trim().slice(0, 50)).filter(Boolean),
      summary: String(project.summary || "").slice(0, 500),
      description: String(project.description || "").slice(0, 3000),
      liveUrl: safeUrl(project.liveUrl).slice(0, 1000),
      metrics: (Array.isArray(project.metrics) ? project.metrics : []).slice(0, 2).map(metric => ({
        value: String(metric?.value || "").slice(0, 40), label: String(metric?.label || "").slice(0, 80),
      })).filter(metric => metric.value || metric.label),
      media: (Array.isArray(project.media) ? project.media : []).slice(0, 12).map(cleanMedia).filter(media => media.url),
      featured: Boolean(project.featured),
    })).filter(project => project.title),
    gallery: (Array.isArray(value.gallery) ? value.gallery : []).slice(0, 500).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      title: String(item?.title || "").trim().slice(0, 140),
      description: String(item?.description || "").trim().slice(0, 1500),
      category: GALLERY_CATEGORIES.includes(item?.category) ? item.category : "events",
      image: { ...cleanMedia(item?.image), kind: "image" },
    })).filter(item => item.title && item.image.url),
    blogs: (Array.isArray(value.blogs) ? value.blogs : []).slice(0, 300).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      kind: item?.kind === "faq" ? "faq" : "blog",
      title: String(item?.title || "").trim().slice(0, 200),
      category: String(item?.category || "").trim().slice(0, 60),
      author: String(item?.author || "").trim().slice(0, 80),
      date: String(item?.date || "").trim().slice(0, 30),
      excerpt: String(item?.excerpt || "").trim().slice(0, 400),
      content: String(item?.content || "").replace(/\r\n/g, "\n").trim().slice(0, 20000),
      cover: { ...cleanMedia(item?.cover), kind: "image" },
      published: item?.published !== false,
    })).filter(item => item.title && item.content),
    story: (Array.isArray(value.story) ? value.story : []).slice(0, 30).map(entry => ({
      id: String(entry?.id || randomUUID()).slice(0, 120),
      year: String(entry?.year || "").trim().slice(0, 20),
      title: String(entry?.title || "").trim().slice(0, 100),
      text: String(entry?.text || "").trim().slice(0, 400),
      image: { ...cleanMedia(entry?.image), kind: "image" },
    })).filter(entry => entry.title || entry.year),
    whatWeDo: (Array.isArray(value.whatWeDo) ? value.whatWeDo : []).slice(0, 24).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      title: String(item?.title || "").trim().slice(0, 100),
      text: String(item?.text || "").trim().slice(0, 400),
      tags: cleanList(Array.isArray(item?.tags) ? item.tags : String(item?.tags || "").split(","), 8, 30),
      image: cleanMedia(item?.image),
      buttonLabel: String(item?.buttonLabel || "").trim().slice(0, 40),
      buttonHref: (() => { const text = String(item?.buttonHref || "").trim(); return /^(https?:\/\/|mailto:|tel:)/i.test(text) || (text.startsWith("/") && !text.startsWith("//")) || text.startsWith("#") ? text.slice(0, 1000) : ""; })(),
    })).filter(item => item.title),
    reviews: (Array.isArray(value.reviews) ? value.reviews : []).slice(0, 60).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      company: String(item?.company || "").trim().slice(0, 80),
      logo: { ...cleanMedia(item?.logo), kind: "image" },
      quote: String(item?.quote || "").replace(/\r\n/g, "\n").trim().slice(0, 600),
      name: String(item?.name || "").trim().slice(0, 80),
      role: String(item?.role || "").trim().slice(0, 100),
      color: /^#[0-9a-f]{6}$/i.test(String(item?.color || "").trim()) ? String(item.color).trim() : "",
      buttonLabel: String(item?.buttonLabel || "").trim().slice(0, 40),
      buttonHref: (() => { const text = String(item?.buttonHref || "").trim(); return /^(https?:\/\/|mailto:|tel:)/i.test(text) || (text.startsWith("/") && !text.startsWith("//")) || text.startsWith("#") ? text.slice(0, 1000) : ""; })(),
    })).filter(item => item.quote && (item.name || item.company)),
    founder: cleanFounder(value.founder), // the older single founder; the Founders tab replaces it
    founders: (Array.isArray(value.founders) ? value.founders : []).slice(0, 12).map(cleanFounder).filter(item => item.name),
    founderSettings: (() => {
      const f = value.founderSettings && typeof value.founderSettings === "object" ? value.founderSettings : {};
      const seconds = Number(f.autoplay);
      return {
        heading: String(f.heading || "").trim().slice(0, 60),
        title: String(f.title || "").trim().slice(0, 120),
        autoplay: Number.isFinite(seconds) ? Math.min(30, Math.max(0, seconds)) : 6,
      };
    })(),
    // "What is it about?" options of the Contact Us page form.
    contactTopics: (Array.isArray(value.contactTopics) ? value.contactTopics : []).slice(0, 30).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      label: String(item?.label || "").trim().slice(0, 80),
    })).filter(item => item.label),
    team: (Array.isArray(value.team) ? value.team : []).slice(0, 60).map(member => ({
      id: String(member?.id || randomUUID()).slice(0, 120),
      name: String(member?.name || "").trim().slice(0, 100),
      role: String(member?.role || "").trim().slice(0, 100),
      bio: String(member?.bio || "").trim().slice(0, 300),
      photo: { ...cleanMedia(member?.photo), kind: "image" },
    })).filter(member => member.name),
    templateMenus: (Array.isArray(value.templateMenus) ? value.templateMenus : []).slice(0, 60).map((item, index) => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      label: String(item?.label || "").trim().slice(0, 80),
      order: index + 1,
    })).filter(item => item.label),
    templates: (Array.isArray(value.templates) ? value.templates : []).slice(0, 1000).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      menuId: String(item?.menuId || "").slice(0, 120),
      title: String(item?.title || "").trim().slice(0, 140),
      description: String(item?.description || "").trim().slice(0, 1500),
      liveUrl: safeLink(item?.liveUrl).slice(0, 1000),
      downloadUrl: /^https?:\/\//i.test(String(item?.downloadUrl || "").trim()) ? String(item.downloadUrl).trim().slice(0, 1000) : "",
      tags: cleanList(item?.tags, 8, 30),
      features: cleanList(item?.features, 8, 60),
      gallery: (Array.isArray(item?.gallery) ? item.gallery : []).slice(0, 6).map(media => ({ ...cleanMedia(media), kind: "image" })).filter(media => media.url),
      image: { ...cleanMedia(item?.image), kind: "image" },
    })).filter(item => item.title && item.menuId),
    templatePlans: (Array.isArray(value.templatePlans) ? value.templatePlans : []).slice(0, 4).map(plan => ({
      id: String(plan?.id || randomUUID()).slice(0, 120),
      name: String(plan?.name || "").trim().slice(0, 60),
      badge: String(plan?.badge || "").trim().slice(0, 30),
      highlight: Boolean(plan?.highlight),
      description: String(plan?.description || "").trim().slice(0, 300),
      priceLabel: String(plan?.priceLabel || "").trim().slice(0, 20),
      price: String(plan?.price || "").trim().slice(0, 30),
      period: String(plan?.period || "").trim().slice(0, 30),
      buttonLabel: String(plan?.buttonLabel || "").trim().slice(0, 40),
      buttonUrl: safeLink(plan?.buttonUrl).slice(0, 1000),
      amount: Math.min(1_000_000, Math.max(0, Math.round((Number(plan?.amount) || 0) * 100) / 100)),
      downloadLimit: Math.min(1000, Math.max(0, Math.round(Number(plan?.downloadLimit) || 0))),
      durationDays: Math.min(3650, Math.max(1, Math.round(Number(plan?.durationDays) || 30))),
      features: cleanList(plan?.features, 14, 120),
    })).filter(plan => plan.name),
    templateSettings: {
      heroTitle: String(value.templateSettings?.heroTitle || "").trim().slice(0, 120),
      heroText: String(value.templateSettings?.heroText || "").trim().slice(0, 600),
      popupTitle: String(value.templateSettings?.popupTitle || "").trim().slice(0, 100),
      popupIntro: String(value.templateSettings?.popupIntro || "").trim().slice(0, 300),
      popupBullets: cleanList(value.templateSettings?.popupBullets, 6, 120),
      popupButton: String(value.templateSettings?.popupButton || "").trim().slice(0, 40),
      plansTitle: String(value.templateSettings?.plansTitle || "").trim().slice(0, 160),
      plansSubtitle: String(value.templateSettings?.plansSubtitle || "").trim().slice(0, 300),
      licenseText: String(value.templateSettings?.licenseText || "").trim().slice(0, 160),
    },
    // Videos page: glass-sidebar menus, the videos inside them, and the page heading.
    videoMenus: (Array.isArray(value.videoMenus) ? value.videoMenus : []).slice(0, 60).map((item, index) => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      label: String(item?.label || "").trim().slice(0, 80),
      order: index + 1,
      icon: String(item?.icon || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40),
      iconImage: { ...cleanMedia(item?.iconImage), kind: "image" },
    })).filter(item => item.label),
    videos: (Array.isArray(value.videos) ? value.videos : []).slice(0, 1000).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      menuId: String(item?.menuId || "").slice(0, 120),
      title: String(item?.title || "").trim().slice(0, 140),
      description: String(item?.description || "").trim().slice(0, 1500),
      tags: cleanList(item?.tags, 8, 30),
      video: { ...cleanMedia(item?.video), kind: "video" },
      poster: { ...cleanMedia(item?.poster), kind: "image" },
    })).filter(item => item.title && item.menuId && item.video.url),
    videoSettings: {
      heroTitle: String(value.videoSettings?.heroTitle || "").trim().slice(0, 120),
      heroText: String(value.videoSettings?.heroText || "").trim().slice(0, 600),
      logo: { ...cleanMedia(value.videoSettings?.logo), kind: "image" },
      clickSound: { ...cleanMedia(value.videoSettings?.clickSound), kind: "audio" },
      clickSoundEnabled: value.videoSettings?.clickSoundEnabled !== false,
      clickSoundVolume: Math.min(1, Math.max(0, Number.isFinite(Number(value.videoSettings?.clickSoundVolume)) ? Number(value.videoSettings.clickSoundVolume) : 0.6)),
    },
    // Freelancer page: glass-sidebar sections, the freelancer profiles inside them (with projects / experience / education), and the page heading.
    freelancerMenus: (Array.isArray(value.freelancerMenus) ? value.freelancerMenus : []).slice(0, 60).map((item, index) => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      label: String(item?.label || "").trim().slice(0, 80),
      order: index + 1,
      icon: String(item?.icon || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40),
      iconImage: { ...cleanMedia(item?.iconImage), kind: "image" },
    })).filter(item => item.label),
    freelancers: (Array.isArray(value.freelancers) ? value.freelancers : []).slice(0, 500).map(item => {
      const mail = String(item?.email || "").trim().slice(0, 200);
      return {
        id: String(item?.id || randomUUID()).slice(0, 120),
        menuId: String(item?.menuId || "").slice(0, 120),
        name: String(item?.name || "").trim().slice(0, 100),
        role: String(item?.role || "").trim().slice(0, 100),
        photo: { ...cleanMedia(item?.photo), kind: "image" },
        skills: cleanList(item?.skills, 30, 40),
        intro: String(item?.intro || "").replace(/\s+/g, " ").trim().slice(0, 240),
        about: String(item?.about || "").replace(/\r\n/g, "\n").trim().slice(0, 6000),
        location: String(item?.location || "").trim().slice(0, 100),
        email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail) ? mail : "",
        linkedin: safeLink(item?.linkedin).slice(0, 1000),
        github: safeLink(item?.github).slice(0, 1000),
        website: safeLink(item?.website).slice(0, 1000),
        projects: (Array.isArray(item?.projects) ? item.projects : []).slice(0, 24).map(project => ({
          id: String(project?.id || randomUUID()).slice(0, 120),
          title: String(project?.title || "").trim().slice(0, 140),
          category: String(project?.category || "").trim().slice(0, 80),
          description: String(project?.description || "").trim().slice(0, 1200),
          image: { ...cleanMedia(project?.image), kind: "image" },
          liveUrl: safeLink(project?.liveUrl).slice(0, 1000),
          sourceUrl: safeLink(project?.sourceUrl).slice(0, 1000),
          tags: cleanList(project?.tags, 12, 30),
        })).filter(project => project.title),
        experience: (Array.isArray(item?.experience) ? item.experience : []).slice(0, 24).map(entry => ({
          id: String(entry?.id || randomUUID()).slice(0, 120),
          role: String(entry?.role || "").trim().slice(0, 120),
          company: String(entry?.company || "").trim().slice(0, 120),
          period: String(entry?.period || "").trim().slice(0, 60),
          description: String(entry?.description || "").trim().slice(0, 1200),
        })).filter(entry => entry.role || entry.company),
        education: (Array.isArray(item?.education) ? item.education : []).slice(0, 12).map(entry => ({
          id: String(entry?.id || randomUUID()).slice(0, 120),
          degree: String(entry?.degree || "").trim().slice(0, 160),
          institute: String(entry?.institute || "").trim().slice(0, 160),
          year: String(entry?.year || "").trim().slice(0, 40),
          details: String(entry?.details || "").trim().slice(0, 400),
        })).filter(entry => entry.degree || entry.institute),
      };
    }).filter(item => item.name && item.menuId),
    freelancerSettings: {
      heroTitle: String(value.freelancerSettings?.heroTitle || "").trim().slice(0, 120),
      heroText: String(value.freelancerSettings?.heroText || "").trim().slice(0, 600),
      logo: { ...cleanMedia(value.freelancerSettings?.logo), kind: "image" },
      connectTitle: String(value.freelancerSettings?.connectTitle || "").trim().slice(0, 120),
      connectText: String(value.freelancerSettings?.connectText || "").trim().slice(0, 400),
      clickSound: { ...cleanMedia(value.freelancerSettings?.clickSound), kind: "audio" },
      clickSoundEnabled: value.freelancerSettings?.clickSoundEnabled !== false,
      clickSoundVolume: Math.min(1, Math.max(0, Number.isFinite(Number(value.freelancerSettings?.clickSoundVolume)) ? Number(value.freelancerSettings.clickSoundVolume) : 0.6)),
    },
    // Projects page: sidebar menus (categories), the projects inside them, and the sidebar texts.
    projectMenus: (Array.isArray(value.projectMenus) ? value.projectMenus : []).slice(0, 60).map((item, index) => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      label: String(item?.label || "").trim().slice(0, 80),
      order: index + 1,
      icon: String(item?.icon || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40),
      iconImage: { ...cleanMedia(item?.iconImage), kind: "image" },
    })).filter(item => item.label),
    projectItems: (Array.isArray(value.projectItems) ? value.projectItems : []).slice(0, 500).map(item => ({
      id: String(item?.id || randomUUID()).slice(0, 120),
      menuId: String(item?.menuId || "").slice(0, 120),
      title: String(item?.title || "").trim().slice(0, 140),
      client: String(item?.client || "").trim().slice(0, 120),
      category: String(item?.category || "").trim().slice(0, 80),
      year: String(item?.year || "").trim().slice(0, 20),
      tags: cleanList(item?.tags, 10, 40),
      summary: String(item?.summary || "").replace(/\s+/g, " ").trim().slice(0, 500),
      description: String(item?.description || "").replace(/\r\n/g, "\n").trim().slice(0, 3000),
      liveUrl: safeLink(item?.liveUrl).slice(0, 1000),
      metrics: (Array.isArray(item?.metrics) ? item.metrics : []).slice(0, 4).map(metric => ({
        value: String(metric?.value || "").trim().slice(0, 40), label: String(metric?.label || "").trim().slice(0, 80),
      })).filter(metric => metric.value || metric.label),
      media: (Array.isArray(item?.media) ? item.media : []).slice(0, 12).map(cleanMedia).filter(media => media.url),
      featured: Boolean(item?.featured),
    })).filter(item => item.title && item.menuId),
    projectSettings: {
      brandName: String(value.projectSettings?.brandName || "").trim().slice(0, 60),
      brandTagline: String(value.projectSettings?.brandTagline || "").trim().slice(0, 60),
      logo: { ...cleanMedia(value.projectSettings?.logo), kind: "image" },
      searchPlaceholder: String(value.projectSettings?.searchPlaceholder || "").trim().slice(0, 40),
      groupTitle: String(value.projectSettings?.groupTitle || "").trim().slice(0, 30),
      featuredTitle: String(value.projectSettings?.featuredTitle || "").trim().slice(0, 30),
      ctaTitle: String(value.projectSettings?.ctaTitle || "").trim().slice(0, 40),
      ctaButton: String(value.projectSettings?.ctaButton || "").trim().slice(0, 24),
      ctaLink: safeLink(value.projectSettings?.ctaLink).slice(0, 300),
      clickSound: { ...cleanMedia(value.projectSettings?.clickSound), kind: "audio" },
      clickSoundEnabled: value.projectSettings?.clickSoundEnabled !== false,
      clickSoundVolume: Math.min(1, Math.max(0, Number.isFinite(Number(value.projectSettings?.clickSoundVolume)) ? Number(value.projectSettings.clickSoundVolume) : 0.6)),
    },
    // Web Development page: featured projects of the scroll showcase (admin-editable).
    featuredProjects: (Array.isArray(value.featuredProjects) ? value.featuredProjects : []).slice(0, 24).map(item => ({
      /* PixelGenix project screenshots */
      longDescription: String(item?.longDescription || "").trim().slice(0, 5000),
      gallery: (Array.isArray(item?.gallery) ? item.gallery : []).slice(0, 20)
        .map(media => ({ ...cleanMedia(media), kind: "image" })).filter(media => media.url),
      id: String(item?.id || randomUUID()).slice(0, 120),
      title: String(item?.title || "").trim().slice(0, 120),
      category: String(item?.category || "").trim().slice(0, 80),
      type: ["static", "dynamic", "ecommerce"].includes(item?.type) ? item.type : "",
      summary: String(item?.summary || "").replace(/\s+/g, " ").trim().slice(0, 200),
      liveUrl: safeLink(item?.liveUrl).slice(0, 1000),
      video: { ...cleanMedia(item?.video), kind: "video" },
      image: { ...cleanMedia(item?.image), kind: "image" },
    })).filter(item => item.title && item.image.url),
    featuredSettings: Object.fromEntries([["enabled", value.featuredSettings?.enabled !== false],
      ...[["line1", 60], ["line2", 60], ["intro", 240], ["gridLabel", 60], ["ctaText", 30], ["nightText", 400], ["nightNote", 200]]
        .map(([key, max]) => [key, String(value.featuredSettings?.[key] || "").trim().slice(0, max)]),
      ["ctaLink", safeLink(value.featuredSettings?.ctaLink).slice(0, 300)]]),
    // Web Development page: Static / Dynamic / E-commerce website projects (admin-editable, shown after the featured showcase).
    webProjects: (Array.isArray(value.webProjects) ? value.webProjects : []).slice(0, 400).map(item => ({
      /* PixelGenix project screenshots */
      longDescription: String(item?.longDescription || "").trim().slice(0, 5000),
      gallery: (Array.isArray(item?.gallery) ? item.gallery : []).slice(0, 20)
        .map(media => ({ ...cleanMedia(media), kind: "image" })).filter(media => media.url),
      id: String(item?.id || randomUUID()).slice(0, 120),
      type: ["static", "dynamic", "ecommerce"].includes(item?.type) ? item.type : "static",
      title: String(item?.title || "").trim().slice(0, 120),
      summary: String(item?.summary || "").replace(/\s+/g, " ").trim().slice(0, 300),
      liveUrl: safeLink(item?.liveUrl).slice(0, 1000),
      tags: cleanList(item?.tags, 8, 30),
      image: { ...cleanMedia(item?.image), kind: "image" },
    })).filter(item => item.title && item.image.url),
    partnersManaged: Boolean(value.partnersManaged),
    partners: (Array.isArray(value.partners) ? value.partners : []).map((item, index) => ({
      id: String(item.id || randomUUID()).slice(0, 120),
      name: String(item.name || "").trim().slice(0, 100),
      logo: { ...cleanMedia(item.logo), kind: "image" },
      order: Math.max(1, Number(item.order) || index + 1),
    })).filter(item => item.name && item.logo.url),
    googleReviews: (Array.isArray(value.googleReviews) ? value.googleReviews : []).slice(0, 8).map(item => ({
      id: String(item.id || randomUUID()).slice(0, 120),
      author: String(item.author || "").trim().slice(0, 120),
      reviewText: String(item.reviewText || "").trim().slice(0, 3000),
      rating: Math.max(1, Math.min(5, Number(item.rating) || 5)),
      date: String(item.date || "").slice(0, 60),
      serviceCategory: ["digital-marketing", "seo", "social-media", "ppc", "local-seo", "web-development", "training", "other"].includes(item.serviceCategory) ? item.serviceCategory : "digital-marketing",
      showOnWebsite: item.showOnWebsite !== false,
      sourceUrl: safeUrl(item.sourceUrl).slice(0, 1000),
    })).filter(item => item.author && item.reviewText),
    industriesManaged: Boolean(value.industriesManaged),
    packagesManaged: Boolean(value.packagesManaged),
    servicesManaged: Boolean(value.servicesManaged),
    services: (Array.isArray(value.services) ? value.services : []).slice(0, 60).map((item, index) => ({
      id: String(item.id || randomUUID()).slice(0, 120),
      title: String(item.title || "").trim().slice(0, 140),
      tag: String(item.tag || "").slice(0, 80),
      description: String(item.description || "").slice(0, 600),
      icon: String(item.icon || "Sparkles").replace(/[^a-zA-Z0-9]/g, "").slice(0, 40),
      tone: ["amber", "rose", "violet", "blue", "indigo", "cyan", "red", "emerald"].includes(item.tone) ? item.tone : "cyan",
      href: (() => { const text = String(item.href || "").trim(); return text.startsWith("#") || text.startsWith("/") ? text.slice(0, 300) : safeLink(text).slice(0, 1000); })(),
      media: cleanMedia(item.media),
      showOnWebsite: item.showOnWebsite !== false,
      order: Math.max(1, Number(item.order) || index + 1),
    })).filter(item => item.title),
    industries: (Array.isArray(value.industries) ? value.industries : []).slice(0, 300).map(item => ({
      id: String(item.id || randomUUID()), name: String(item.name || "").trim().slice(0, 100),
      icon: String(item.icon || "Activity").replace(/[^a-zA-Z]/g, "").slice(0, 40),
      showOnWebsite: item.showOnWebsite !== false,
    })).filter(item => item.name),
    packages: (Array.isArray(value.packages) ? value.packages : []).slice(0, 100).map((item, index) => ({
      id: String(item.id || randomUUID()), name: String(item.name || "").trim().slice(0, 100),
      audience: String(item.audience || "").slice(0, 300), price: String(item.price || "").slice(0, 60),
      note: String(item.note || "").slice(0, 60),
      features: (Array.isArray(item.features) ? item.features : []).slice(0, 30).map(feature => String(feature).slice(0, 200)),
      featured: Boolean(item.featured), order: Math.max(1, Number(item.order) || index + 1),
      buttonLabel: String(item.buttonLabel || "").trim().slice(0, 60),
      buttonHref: (() => { const text = String(item.buttonHref || "").trim(); return text.startsWith("#") ? text.slice(0, 200) : safeLink(text).slice(0, 1000); })(),
      popupId: String(item.popupId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120),
    })).filter(item => item.name),
  };
}
function cleanMenu(body) {
  return body.filter(entry => entry && typeof entry === "object").map((entry, index) => {
    const slug = slugify(entry.slug || entry.label);
    const items = (Array.isArray(entry.items) ? entry.items : []).filter(child => child && typeof child === "object").map((child, childIndex) => ({
      id: String(child.id || randomUUID()), label: String(child.label || "").slice(0, 80),
      slug: slugify(child.slug || child.label), href: `/services/${slugify(child.slug || child.label)}`,
      enabled: child.enabled !== false, order: childIndex, pageContent: cleanPage(child.pageContent),
    })).filter(child => child.label);
    return { id: String(entry.id || randomUUID()), label: String(entry.label || "").slice(0, 80), slug,
      type: entry.type === "link" ? "link" : "dropdown", href: `/menu/${slug}`,
      enabled: entry.enabled !== false, order: index, pageContent: cleanPage(entry.pageContent), items };
  }).filter(item => item.label);
}
router.get("/menu", async (_req, res, next) => {
  try {
    await syncCodePages().catch(error => console.error("[code-pages] sync failed:", error.message)); // pages written in code show up here
    const menu = await readMenu({ fresh: true });
    res.json(menu.some(isArchive) ? archiveMenu(menu, await homepageProjects()) : menu);
  } catch (error) { next(error); }
});
router.put("/menu", async (req, res, next) => {
  try {
    if (!Array.isArray(req.body)) return res.status(400).json({ message: "Menu must be an array." });
    const manualMenu = cleanMenu(stripLinked(req.body));
    const clean = manualMenu.some(isArchive) ? archiveMenu(manualMenu, await homepageProjects()) : manualMenu;
    const slugs = clean.flatMap(entry => [entry.slug, ...entry.items.map(child => child.slug)]);
    if (new Set(slugs).size !== slugs.length) return res.status(400).json({ message: "Menu and submenu URL slugs must be unique." });
    await writeMenu(clean);
    res.json({ message: "Menu and custom page sections saved to MongoDB.", menu: clean });
  } catch (error) { next(error); }
});
export default router;