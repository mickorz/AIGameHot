// 英文版用的行业词：类别、标签、主题和公司的英文名。键是 taxonomy.ts、topics.json 里的中文写法或 key；
// 换行业时和它们一起改。网页英文页和英文的公开接口都读这里，没写到的词照原样显示；tests/industry-english.standalone.test.ts 检查都写到了。
import type { CATEGORIES } from "./taxonomy.ts";

type CategoryKey = (typeof CATEGORIES)[number]["key"];

/** 类别：筛选标签、分类 RSS 标题、日报栏目。 */
export const CATEGORY_EN: Record<CategoryKey, { label: string; feedLabel: string; section: string }> = {
  "new-games": { label: "New Games", feedLabel: "New Games", section: "New game releases" },
  platform: { label: "Platforms", feedLabel: "Platform News", section: "Platform news" },
  industry: { label: "Industry", feedLabel: "Industry News", section: "Industry news" },
  tech: { label: "Tech & Engines", feedLabel: "Tech & Engines", section: "Tech & engines" },
  tip: { label: "Tutorials", feedLabel: "Tutorials", section: "Tips & opinions" },
  opinion: { label: "Opinion", feedLabel: "Opinion", section: "Tips & opinions" },
};

/** 标签（含 TAG_DISPLAY 里给读者看的短词）。 */
export const TAG_EN: Record<string, string> = {
  新游上线: "New games", "游戏更新": "Game updates", 平台动态: "Platforms", "行业动态": "Industry", "政策/监管": "Policy", 政策: "Policy",
  "市场/数据": "Market data", 市场: "Market", "技术/引擎": "Tech & engines", 技术: "Tech", "开发工具": "Dev tools",
  "教程/实践": "Tutorials", 教程: "Tutorials", "现象/趋势": "Trends", 趋势: "Trends", "观点评论": "Opinion",
  "非游戏/通用工具": "General tools", 其他: "Other",
  "休闲游戏": "Casual", "超休闲": "Hyper-casual", "独立游戏": "Indie", "IO游戏": ".io games", "多人在线": "Multiplayer",
  "3D": "3D", "2D": "2D", "像素": "Pixel art", WebGL: "WebGL", WebAssembly: "WebAssembly", Unity: "Unity", Godot: "Godot",
  Construct: "Construct", GDevelop: "GDevelop", "移动端适配": "Mobile", "变现/广告": "Monetization", 变现: "Monetization",
  "运营/社区": "Operations", 运营: "Operations", "AI+游戏": "AI & games",
  Poki: "Poki", CrazyGames: "CrazyGames", "itch.io": "itch.io", Newgrounds: "Newgrounds", "Yandex Games": "Yandex Games",
  Voodoo: "Voodoo",
};

/** 主题（topics.json 的 slug）：名字和一句话介绍。 */
export const TOPIC_EN: Record<string, { name: string; definition: string }> = {
  poki: { name: "Poki", definition: "Poki's platform features, policies, curation and business moves." },
  crazygames: { name: "CrazyGames", definition: "CrazyGames' platform updates, developer services, events and company news." },
  "itch-io": { name: "itch.io", definition: "itch.io's features, revenue share, events and community ecosystem." },
  godot: { name: "Godot", definition: "Godot Engine releases, web export capabilities and the community." },
  unity: { name: "Unity", definition: "Unity's releases, WebGL export, policies and business news." },
  gdevelop: { name: "GDevelop", definition: "GDevelop's no-code engine updates, publishing features and community events." },
  "webgl-wasm": { name: "WebGL & WebAssembly", definition: "Browser graphics and runtime advances: WebGL/WebGPU, WASM performance, loading and compatibility." },
  monetization: { name: "Monetization", definition: "Ad revenue, IAP, publishing deals and user acquisition for web games." },
  "indie-web": { name: "Indie Web Games", definition: "How indie developers ship, iterate and survive on web platforms." },
  "multiplayer-web": { name: "Web Multiplayer", definition: ".io and other web multiplayer games: netcode, rooms and live ops." },
  "ai-plus-games": { name: "AI & Games", definition: "AI-generated content, AI NPCs and AI tooling in web game development." },
  "new-games": { name: "New Games", definition: "New web games shipping across platforms, launches and picks worth trying." },
  "platform-updates": { name: "Platform Updates", definition: "Platform features, policy changes, events and revenue share updates." },
  "engine-updates": { name: "Engines & Tools", definition: "Game engine and tool releases, new features and workflow improvements." },
  "market-data": { name: "Market Data", definition: "Market size, player numbers, platform traffic and genre trend reports." },
  tutorials: { name: "Tutorials", definition: "Hands-on lessons: engine usage, monetization, launch flow and real postmortems." },
  trends: { name: "Trends", definition: "What's changing in web games: new genres, platform shifts and ecosystem moves." },
  opinions: { name: "Opinion", definition: "Developers, platforms and observers on the ecosystem: business models and predictions." },
  policy: { name: "Policy & Regulation", definition: "Web game related laws, licenses, minor protection and platform compliance." },
};

/** 主题分组（topics.json 的 groups）。 */
export const TOPIC_GROUP_EN: Record<string, { name: string; blurb: string }> = {
  company: { name: "Platforms & Companies", blurb: "Follow the key platforms and companies: releases, features and moves" },
  field: { name: "Tech Areas", blurb: "Go deep by area: WebGL, engines, multiplayer, monetization…" },
  genre: { name: "Content Types", blurb: "Browse by kind: new games, platform news, tutorials, opinion…" },
};

/** 日报报头“N 款新游”。 */
export const RELEASE_UNIT_EN = { one: "new game", many: "new games" };
