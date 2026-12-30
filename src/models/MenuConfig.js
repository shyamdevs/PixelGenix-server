import mongoose from "mongoose";
const mediaSchema = new mongoose.Schema({
  kind: { type: String, enum: ["image", "video", "audio"], default: "image" },
  source: { type: String, enum: ["upload", "url"], default: "url" },
  url: { type: String, default: "", maxlength: 2000 },
}, { _id: false });
const fieldSchema = new mongoose.Schema({
  id: String, key: String, label: String, type: { type: String, enum: ["text", "textarea", "number", "email", "url", "select", "checkbox", "media"], default: "text" },
  placeholder: String, helpText: String, required: Boolean, options: [String], value: mongoose.Schema.Types.Mixed,
}, { _id: false });
const cardSchema = new mongoose.Schema({
  id: String, title: String, shortInfo: String, description: String, liveUrl: String,
  media: { type: mediaSchema, default: () => ({}) }, values: mongoose.Schema.Types.Mixed,
}, { _id: false });
const sectionSchema = new mongoose.Schema({
  id: String, name: String, type: { type: String, enum: ["hero", "cards", "content", "custom"], default: "custom" }, enabled: { type: Boolean, default: true },
  columnsDesktop: { type: Number, min: 1, max: 4, default: 3 }, columnsTablet: { type: Number, min: 1, max: 3, default: 2 }, columnsMobile: { type: Number, min: 1, max: 2, default: 1 },
  mediaWidth: { type: String, default: "100%" }, mediaHeight: { type: String, default: "auto" }, objectFit: { type: String, enum: ["cover", "contain", "fill"], default: "cover" },
  fields: { type: [fieldSchema], default: [] }, cardFields: { type: [fieldSchema], default: [] }, cards: { type: [cardSchema], default: [] },
}, { _id: false });
const partnerSchema = new mongoose.Schema({
  id: String,
  name: { type: String, default: "", maxlength: 100 },
  logo: { type: mediaSchema, default: () => ({ kind: "image", source: "url", url: "" }) },
  order: { type: Number, min: 1, default: 1 },
}, { _id: false });
const googleReviewSchema = new mongoose.Schema({
  id: String,
  author: { type: String, required: true, maxlength: 120 },
  reviewText: { type: String, required: true, maxlength: 3000 },
  rating: { type: Number, min: 1, max: 5, default: 5 },
  date: { type: String, default: "", maxlength: 60 },
  serviceCategory: { type: String, enum: ["digital-marketing", "seo", "social-media", "ppc", "local-seo", "web-development", "training", "other"], default: "digital-marketing" },
  showOnWebsite: { type: Boolean, default: true },
  sourceUrl: { type: String, default: "", maxlength: 1000 },
}, { _id: false });
const projectMetricSchema = new mongoose.Schema({
  value: { type: String, default: "", maxlength: 40 },
  label: { type: String, default: "", maxlength: 80 },
}, { _id: false });
const projectSchema = new mongoose.Schema({
  id: String,
  title: { type: String, required: true, maxlength: 140 },
  client: { type: String, default: "", maxlength: 120 },
  category: { type: String, default: "Other", maxlength: 80 },
  tags: { type: [String], default: [] },
  summary: { type: String, default: "", maxlength: 500 },
  description: { type: String, default: "", maxlength: 3000 },
  liveUrl: { type: String, default: "", maxlength: 1000 },
  metrics: { type: [projectMetricSchema], default: [] },
  media: { type: [mediaSchema], default: [] },
  featured: { type: Boolean, default: false },
}, { _id: false });
const galleryItemSchema = new mongoose.Schema({
  id: String,
  title: { type: String, default: "", maxlength: 140 },
  description: { type: String, default: "", maxlength: 1500 },
  category: { type: String, enum: ["awards", "trainee-interns", "events", "our-office", "projects"], default: "events" },
  image: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const blogSchema = new mongoose.Schema({
  id: String,
  kind: { type: String, enum: ["blog", "faq"], default: "blog" },
  title: { type: String, default: "", maxlength: 200 },
  category: { type: String, default: "", maxlength: 60 },
  author: { type: String, default: "", maxlength: 80 },
  date: { type: String, default: "", maxlength: 30 },
  excerpt: { type: String, default: "", maxlength: 400 },
  content: { type: String, default: "", maxlength: 20000 },
  cover: { type: mediaSchema, default: () => ({}) },
  published: { type: Boolean, default: true },
}, { _id: false });
const storySchema = new mongoose.Schema({
  id: String,
  year: { type: String, default: "", maxlength: 20 },
  title: { type: String, default: "", maxlength: 100 },
  text: { type: String, default: "", maxlength: 400 },
  image: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const teamSchema = new mongoose.Schema({
  id: String,
  name: { type: String, default: "", maxlength: 100 },
  role: { type: String, default: "", maxlength: 100 },
  bio: { type: String, default: "", maxlength: 300 },
  photo: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const founderSchema = new mongoose.Schema({
  id: String,
  heading: { type: String, default: "", maxlength: 60 },
  title: { type: String, default: "", maxlength: 120 },
  cutout: { type: Boolean, default: true },
  label: { type: String, default: "", maxlength: 60 },
  name: { type: String, default: "", maxlength: 100 },
  role: { type: String, default: "", maxlength: 100 },
  bio: { type: String, default: "", maxlength: 500 },
  backText: { type: String, default: "", maxlength: 40 },
  backTextColor: { type: String, default: "", maxlength: 9 },
  backTextOpacity: { type: Number, default: 95 },
  overlay: { type: Number, default: 35 },
  bgImage: { type: mediaSchema, default: () => ({}) },
  personImage: { type: mediaSchema, default: () => ({}) },
  buttonLabel: { type: String, default: "", maxlength: 40 },
  buttonHref: { type: String, default: "", maxlength: 1000 },
}, { _id: false });
const founderSettingsSchema = new mongoose.Schema({
  heading: { type: String, default: "", maxlength: 60 },
  title: { type: String, default: "", maxlength: 120 },
  autoplay: { type: Number, default: 6 },
}, { _id: false });
const templateMenuSchema = new mongoose.Schema({
  id: String,
  label: { type: String, default: "", maxlength: 80 },
  order: { type: Number, default: 0 },
}, { _id: false });
const templateItemSchema = new mongoose.Schema({
  id: String,
  menuId: { type: String, default: "", maxlength: 120 },
  title: { type: String, default: "", maxlength: 140 },
  description: { type: String, default: "", maxlength: 1500 },
  liveUrl: { type: String, default: "", maxlength: 1000 },
  downloadUrl: { type: String, default: "", maxlength: 1000 }, // the source files (zip / Drive / GitHub link). Never sent to the public site: only buyers get it.
  tags: { type: [String], default: [] },
  features: { type: [String], default: [] },
  gallery: { type: [mediaSchema], default: [] },
  image: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const templatePlanSchema = new mongoose.Schema({
  id: String,
  name: { type: String, default: "", maxlength: 60 },
  badge: { type: String, default: "", maxlength: 30 },
  highlight: { type: Boolean, default: false },
  description: { type: String, default: "", maxlength: 300 },
  priceLabel: { type: String, default: "", maxlength: 20 },
  price: { type: String, default: "", maxlength: 30 },
  period: { type: String, default: "", maxlength: 30 },
  buttonLabel: { type: String, default: "", maxlength: 40 },
  buttonUrl: { type: String, default: "", maxlength: 1000 },
  amount: { type: Number, default: 0 },        // price in rupees charged through Razorpay (0 = cannot be bought online)
  downloadLimit: { type: Number, default: 0 }, // template downloads allowed per plan period (0 = unlimited)
  durationDays: { type: Number, default: 30 }, // how long a purchase lasts
  features: { type: [String], default: [] },
}, { _id: false });
const templateSettingsSchema = new mongoose.Schema({
  heroTitle: { type: String, default: "", maxlength: 120 },
  heroText: { type: String, default: "", maxlength: 600 },
  popupTitle: { type: String, default: "", maxlength: 100 },
  popupIntro: { type: String, default: "", maxlength: 300 },
  popupBullets: { type: [String], default: [] },
  popupButton: { type: String, default: "", maxlength: 40 },
  plansTitle: { type: String, default: "", maxlength: 160 },
  plansSubtitle: { type: String, default: "", maxlength: 300 },
  licenseText: { type: String, default: "", maxlength: 160 },
}, { _id: false });
const videoMenuSchema = new mongoose.Schema({
  id: String,
  label: { type: String, default: "", maxlength: 80 },
  order: { type: Number, default: 0 },
  icon: { type: String, default: "", maxlength: 40 },
  iconImage: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const videoItemSchema = new mongoose.Schema({
  id: String,
  menuId: { type: String, default: "", maxlength: 120 },
  title: { type: String, default: "", maxlength: 140 },
  description: { type: String, default: "", maxlength: 1500 },
  tags: { type: [String], default: [] },
  video: { type: mediaSchema, default: () => ({}) },
  poster: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const videoSettingsSchema = new mongoose.Schema({
  heroTitle: { type: String, default: "", maxlength: 120 },
  heroText: { type: String, default: "", maxlength: 600 },
  logo: { type: mediaSchema, default: () => ({}) },
  // sidebar menu click sound (empty url = the built-in soft click)
  clickSound: { type: mediaSchema, default: () => ({}) },
  clickSoundEnabled: { type: Boolean, default: true },
  clickSoundVolume: { type: Number, default: 0.6, min: 0, max: 1 },
}, { _id: false });
const freelancerProjectSchema = new mongoose.Schema({
  id: String,
  title: { type: String, default: "", maxlength: 140 },
  category: { type: String, default: "", maxlength: 80 },
  description: { type: String, default: "", maxlength: 1200 },
  image: { type: mediaSchema, default: () => ({}) },
  liveUrl: { type: String, default: "", maxlength: 1000 },
  sourceUrl: { type: String, default: "", maxlength: 1000 },
  tags: { type: [String], default: [] },
}, { _id: false });
const freelancerExperienceSchema = new mongoose.Schema({
  id: String,
  role: { type: String, default: "", maxlength: 120 },
  company: { type: String, default: "", maxlength: 120 },
  period: { type: String, default: "", maxlength: 60 },
  description: { type: String, default: "", maxlength: 1200 },
}, { _id: false });
const freelancerEducationSchema = new mongoose.Schema({
  id: String,
  degree: { type: String, default: "", maxlength: 160 },
  institute: { type: String, default: "", maxlength: 160 },
  year: { type: String, default: "", maxlength: 40 },
  details: { type: String, default: "", maxlength: 400 },
}, { _id: false });
const freelancerSchema = new mongoose.Schema({
  id: String,
  menuId: { type: String, default: "", maxlength: 120 },
  name: { type: String, default: "", maxlength: 100 },
  role: { type: String, default: "", maxlength: 100 },
  photo: { type: mediaSchema, default: () => ({}) },
  skills: { type: [String], default: [] },
  intro: { type: String, default: "", maxlength: 240 },
  about: { type: String, default: "", maxlength: 6000 },
  location: { type: String, default: "", maxlength: 100 },
  email: { type: String, default: "", maxlength: 200 },
  linkedin: { type: String, default: "", maxlength: 1000 },
  github: { type: String, default: "", maxlength: 1000 },
  website: { type: String, default: "", maxlength: 1000 },
  projects: { type: [freelancerProjectSchema], default: [] },
  experience: { type: [freelancerExperienceSchema], default: [] },
  education: { type: [freelancerEducationSchema], default: [] },
}, { _id: false });
const freelancerSettingsSchema = new mongoose.Schema({
  heroTitle: { type: String, default: "", maxlength: 120 },
  heroText: { type: String, default: "", maxlength: 600 },
  logo: { type: mediaSchema, default: () => ({}) },
  connectTitle: { type: String, default: "", maxlength: 120 },
  connectText: { type: String, default: "", maxlength: 400 },
  clickSound: { type: mediaSchema, default: () => ({}) },
  clickSoundEnabled: { type: Boolean, default: true },
  clickSoundVolume: { type: Number, default: 0.6, min: 0, max: 1 },
}, { _id: false });
const projectItemSchema = new mongoose.Schema({
  id: String,
  menuId: { type: String, default: "", maxlength: 120 },
  title: { type: String, default: "", maxlength: 140 },
  client: { type: String, default: "", maxlength: 120 },
  category: { type: String, default: "", maxlength: 80 },
  year: { type: String, default: "", maxlength: 20 },
  tags: { type: [String], default: [] },
  summary: { type: String, default: "", maxlength: 500 },
  description: { type: String, default: "", maxlength: 3000 },
  liveUrl: { type: String, default: "", maxlength: 1000 },
  metrics: { type: [projectMetricSchema], default: [] },
  media: { type: [mediaSchema], default: [] },
  featured: { type: Boolean, default: false },
}, { _id: false });
/* Web Development page: the "featured projects" scroll showcase (sky ribbon -> grid -> night sphere). */
const featuredProjectSchema = new mongoose.Schema({
  /* PixelGenix project screenshots */
  longDescription: { type: String, default: "", maxlength: 5000 },
  gallery: { type: [mediaSchema], default: [] },
  video: { type: mediaSchema, default: () => ({ kind: "video" }) },
  id: String, title: { type: String, default: "", maxlength: 120 }, category: { type: String, default: "", maxlength: 80 },
  // Which website type this featured project belongs to ("" = older projects: the client works it out from the category text).
  type: { type: String, enum: ["", "static", "dynamic", "ecommerce"], default: "" },
  summary: { type: String, default: "", maxlength: 200 }, liveUrl: { type: String, default: "", maxlength: 1000 },
  image: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
/* Web Development page: "Static / Dynamic / E-commerce" website projects shown after the featured showcase (and on the "See all" pages). */
const webProjectSchema = new mongoose.Schema({
  /* PixelGenix project screenshots */
  longDescription: { type: String, default: "", maxlength: 5000 },
  gallery: { type: [mediaSchema], default: [] },
  id: String, type: { type: String, enum: ["static", "dynamic", "ecommerce"], default: "static" },
  title: { type: String, default: "", maxlength: 120 }, summary: { type: String, default: "", maxlength: 300 },
  liveUrl: { type: String, default: "", maxlength: 1000 }, tags: { type: [String], default: [] },
  image: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const featuredSettingsSchema = new mongoose.Schema({
  enabled: { type: Boolean, default: true },
  line1: { type: String, default: "", maxlength: 60 }, line2: { type: String, default: "", maxlength: 60 },
  intro: { type: String, default: "", maxlength: 240 }, gridLabel: { type: String, default: "", maxlength: 60 },
  ctaText: { type: String, default: "", maxlength: 30 }, ctaLink: { type: String, default: "", maxlength: 300 },
  nightText: { type: String, default: "", maxlength: 400 }, nightNote: { type: String, default: "", maxlength: 200 },
}, { _id: false });
const projectsSettingsSchema = new mongoose.Schema({
  brandName: { type: String, default: "", maxlength: 60 },
  brandTagline: { type: String, default: "", maxlength: 60 },
  logo: { type: mediaSchema, default: () => ({}) },
  searchPlaceholder: { type: String, default: "", maxlength: 40 },
  groupTitle: { type: String, default: "", maxlength: 30 },
  featuredTitle: { type: String, default: "", maxlength: 30 },
  ctaTitle: { type: String, default: "", maxlength: 40 },
  ctaButton: { type: String, default: "", maxlength: 24 },
  ctaLink: { type: String, default: "", maxlength: 300 },
  clickSound: { type: mediaSchema, default: () => ({}) },
  clickSoundEnabled: { type: Boolean, default: true },
  clickSoundVolume: { type: Number, default: 0.6, min: 0, max: 1 },
}, { _id: false });
const legacyCardSchema = new mongoose.Schema({
  id: String, title: String, shortInfo: String, description: String, liveUrl: String,
  media: { type: mediaSchema, default: () => ({}) },
}, { _id: false });
const automationCard = new mongoose.Schema({
  id: String, title: { type: String, maxlength: 100 }, description: { type: String, maxlength: 360 }, image: mediaSchema,
}, { _id: false });
const graphicProject = new mongoose.Schema({
 id:String, title:{type:String,maxlength:100}, description:{type:String,maxlength:360},
 category:String, link:String, image:mediaSchema,
}, {_id:false});
const cutProject = new mongoose.Schema({
 id:String, title:{type:String,maxlength:100}, description:{type:String,maxlength:360},
 category:String, video:mediaSchema, image:mediaSchema,
}, {_id:false});
const mobileAppCard = new mongoose.Schema({
 id:String,title:{type:String,maxlength:180},description:{type:String,maxlength:1200},
 icon:String,color:String,heading:String,action:String,result:String,image:mediaSchema
},{_id:false});
const mobileProjectCard = new mongoose.Schema({
 id:String,title:{type:String,maxlength:80},category:String,description:String,tech:String,study:String,image:mediaSchema,concept:String
},{_id:false});
const analyticsCard = new mongoose.Schema({
 id:String,title:String,chart:String,category:String,description:String,heading:String,tech:String,solution:String,result:String,example:String,image:mediaSchema
},{_id:false});
const programmingCard = new mongoose.Schema({
 id:String,title:String,icon:String,category:String,description:String,steps:String,tech:String,features:String,result:String,image:mediaSchema
},{_id:false});
const crmCard = new mongoose.Schema({
 id:String,title:String,icon:String,category:String,description:String,example:String,solution:String,values:String,trend:String,team:String,demo:Boolean,tech:String,features:String,result:String,image:mediaSchema
},{_id:false});
const shieldCard = new mongoose.Schema({
 id:String,title:String,icon:String,category:String,description:String,solution:String,before:String,after:String,approved:Boolean,tech:String,result:String,image:mediaSchema
},{_id:false});
const relayCard = new mongoose.Schema({
 id:String,title:String,description:String,channel:String
},{_id:false});
const altitudeCard = new mongoose.Schema({
 id:String,title:String,description:String,channel:String
},{_id:false});
const apexCard = new mongoose.Schema({
 id:String,title:String,description:String,channel:String
},{_id:false});
const forgeCard = new mongoose.Schema({
 id:String,title:String,description:String,channel:String
},{_id:false});
const pageSchema = new mongoose.Schema({
 paradeInitialized:Boolean, paradeExpanded:Boolean, paradeData:mongoose.Schema.Types.Mixed,
 forgeInitialized:Boolean,
 forgeModules:{type:[forgeCard],default:undefined},
 forgeIndustries:{type:[forgeCard],default:undefined},forgeFaq:{type:[forgeCard],default:undefined},
 apexInitialized:Boolean,
 apexServices:{type:[apexCard],default:undefined},
 apexPlatforms:{type:[apexCard],default:undefined},apexFaq:{type:[apexCard],default:undefined},
 altitudeInitialized:Boolean,
 altitudeServices:{type:[altitudeCard],default:undefined},
 altitudeHosting:{type:[altitudeCard],default:undefined},altitudeFaq:{type:[altitudeCard],default:undefined},
 relayInitialized:Boolean,
 relayServices:{type:[relayCard],default:undefined},
 relayIndustries:{type:[relayCard],default:undefined},relayFaq:{type:[relayCard],default:undefined},
 shieldInitialized:Boolean,
 shieldServices:{type:[shieldCard],default:undefined},shieldTools:{type:[shieldCard],default:undefined},
 shieldIndustries:{type:[shieldCard],default:undefined},shieldProjects:{type:[shieldCard],default:undefined},
 crmInitialized:Boolean,
crmFeatures:{type:[crmCard],default:undefined}, crmServices:{type:[crmCard],default:undefined},crmReports:{type:[crmCard],default:undefined},
 crmIndustries:{type:[crmCard],default:undefined},crmProjects:{type:[crmCard],default:undefined},
 swInitialized:Boolean, swStudioReady:Boolean,
swSolutions:{type:[programmingCard],default:undefined}, swServices:{type:[programmingCard],default:undefined},swTools:{type:[programmingCard],default:undefined},
 swIndustries:{type:[programmingCard],default:undefined},swProjects:{type:[programmingCard],default:undefined},
 dsInitialized:Boolean,
 dsServices:{type:[analyticsCard],default:undefined},dsTools:{type:[analyticsCard],default:undefined},
 dsIndustries:{type:[analyticsCard],default:undefined},dsCases:{type:[analyticsCard],default:undefined},
  appProjects:{type:[mobileProjectCard],default:undefined},
  appServices:{type:[mobileAppCard],default:undefined},
  appIndustries:{type:[mobileAppCard],default:undefined},
  appTools:{type:[mobileAppCard],default:undefined},
  appFaq:{type:[mobileAppCard],default:undefined},
  cutPair: {type:new mongoose.Schema({before:mediaSchema,after:mediaSchema},{_id:false}),default:undefined},
  cutServices: {type:[automationCard],default:undefined},
  cutPortfolio: {type:[cutProject],default:undefined},
  cutTools: {type:[automationCard],default:undefined},
  cutIndustries: {type:[automationCard],default:undefined},
  gdServices: {type:[automationCard], default:undefined},
  gdTools: {type:[automationCard], default:undefined},
  gdIndustries: {type:[automationCard], default:undefined},
  gdPortfolio: {type:[graphicProject], default:undefined},
  gdUseArchive: {type:Boolean,default:undefined},
  aiServices: { type: [automationCard], default: undefined },
  aiTools: { type: [automationCard], default: undefined },
  aiIndustries: { type: [automationCard], default: undefined },
  builderVersion: { type: Boolean, default: false },
  title: String, subtitle: String, description: String, body: String,
  heroMedia: { type: mediaSchema, default: () => ({}) }, cards: { type: [legacyCardSchema], default: [] },
  sections: { type: [sectionSchema], default: [] },
  projects: { type: [projectSchema], default: [] },
  gallery: { type: [galleryItemSchema], default: [] },
  blogs: { type: [blogSchema], default: [] },
  team: { type: [teamSchema], default: [] },
  founder: { type: founderSchema, default: () => ({}) },
  founders: { type: [founderSchema], default: [] },
  founderSettings: { type: founderSettingsSchema, default: () => ({}) },
  story: { type: [storySchema], default: [] },
  whatWeDo: { type: [mongoose.Schema.Types.Mixed], default: [] },
  reviews: { type: [mongoose.Schema.Types.Mixed], default: [] },
  templateMenus: { type: [templateMenuSchema], default: [] },
  templates: { type: [templateItemSchema], default: [] },
  templatePlans: { type: [templatePlanSchema], default: [] },
  templateSettings: { type: templateSettingsSchema, default: () => ({}) },
  videoMenus: { type: [videoMenuSchema], default: [] },
  videos: { type: [videoItemSchema], default: [] },
  videoSettings: { type: videoSettingsSchema, default: () => ({}) },
  freelancerMenus: { type: [videoMenuSchema], default: [] },
  freelancers: { type: [freelancerSchema], default: [] },
  freelancerSettings: { type: freelancerSettingsSchema, default: () => ({}) },
  projectMenus: { type: [videoMenuSchema], default: [] },
  projectItems: { type: [projectItemSchema], default: [] },
  projectSettings: { type: projectsSettingsSchema, default: () => ({}) },
  featuredProjects: { type: [featuredProjectSchema], default: [] },
  featuredSettings: { type: featuredSettingsSchema, default: () => ({}) },
  webProjects: { type: [webProjectSchema], default: [] },
  partnersManaged: { type: Boolean, default: false },
  partners: { type: [partnerSchema], default: [] },
  googleReviews: { type: [googleReviewSchema], default: [] },
  industriesManaged: { type: Boolean, default: false }, packagesManaged: { type: Boolean, default: false },
  servicesManaged: { type: Boolean, default: false },
  services: { type: [mongoose.Schema.Types.Mixed], default: [] },
  industries: { type: [mongoose.Schema.Types.Mixed], default: [] },
  packages: { type: [mongoose.Schema.Types.Mixed], default: [] },
  design: { type: mongoose.Schema.Types.Mixed, default: null },
  importDesign: { type: mongoose.Schema.Types.Mixed, default: null },
  codeSource: { type: mongoose.Schema.Types.Mixed, default: null },
  codeContributions: { type: [mongoose.Schema.Types.Mixed], default: [] },
}, { _id: false });
const submenuSchema = new mongoose.Schema({
  id: String, label: { type: String, required: true, maxlength: 80 }, slug: String, href: String,
  enabled: { type: Boolean, default: true }, order: Number, pageContent: { type: pageSchema, default: () => ({}) },
}, { _id: false });
const menuSchema = new mongoose.Schema({
  id: String, label: { type: String, required: true, maxlength: 80 }, slug: String,
  type: { type: String, enum: ["link", "dropdown"], default: "dropdown" }, href: String,
  enabled: { type: Boolean, default: true }, order: Number, pageContent: { type: pageSchema, default: () => ({}) },
  items: { type: [submenuSchema], default: [] },
}, { _id: false });
const configSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "primary" }, items: { type: [menuSchema], default: [] },
}, { collection: "menu_configs", timestamps: true, versionKey: false });
export default mongoose.models.MenuConfig || mongoose.model("MenuConfig", configSchema);