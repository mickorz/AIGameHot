// 这个行业的分类体系：类别、标签词表、公司（主体）名录，以及防止张冠李戴的身份词典。
// 模型按这里的词表打标签，主题页（topics.json）按标签归类，筛选栏按类别分组。
// 换行业时：类别的 key 会出现在网址里（/all?category=…），上线后就不要再改；标签和名录可以随时增减。

/**
 * 网页上的类别（筛选栏、卡片角标、RSS 分类订阅）。key 是网址和接口里的身份，上线后不要改。
 * section 是日报里的分节标题（几个类别可以共用一节，按这里的顺序排）；guide 告诉结构抽取模型这一类收什么、
 * 和相邻类别的边界在哪（总的归类原则写在 prompts/structure.md 里）。
 * commentary 标出评论类（教程、观点）：日报写过的事又有评论类的后续报道，只占一行快讯（报道它的信源够多时除外）。
 * 没归上类的资料在日报里放进第一个 key 为 industry 的类别所在的节（没有就放最后一节）。
 * tagColor 是飞书推送卡片里跟在标题后面的这一类小标签的颜色（飞书 text_tag 的颜色名）。
 * feedLabel 是分类 RSS 标题里的名字（不写就用 label）。公开接口、RSS 和 MCP 里要把一类并进另一类发布，写在站点设置里（site/site.ts 的 PUBLIC_CATEGORIES）。
 */
export const CATEGORIES = [
  { key: "new-games", tagColor: "indigo", label: "新游", feedLabel: "新游上线", section: "新游上线", guide: "H5/网页游戏本身的新发布与版本变化：新游戏上线、平台首发、大版本或玩法更新、下架停运。一次活动或一篇公告没有新游戏或新版本，不算新游。" },
  { key: "platform", tagColor: "turquoise", label: "平台", feedLabel: "平台动态", section: "平台动态", guide: "游戏平台与分发渠道自己的动作：功能上新、政策与分成调整、活动比赛、流量入口变化（Poki、CrazyGames、itch.io、Yandex Games 等）。开发者发的游戏不因发在某平台而归成平台。" },
  { key: "industry", tagColor: "orange", label: "行业", feedLabel: "行业动态", section: "行业动态", guide: "已发生的公司经营、融资并购、人事、合作、诉讼、政策监管、真实安全事件及调查进展，以及市场规模与用户数据。新闻由当事人发帖、带有态度，也不因此变成观点。" },
  { key: "tech", tagColor: "violet", label: "技术", feedLabel: "技术与引擎", section: "技术与引擎", guide: "以技术本身为主的发布与研究：游戏引擎（Unity、Godot、Construct、GDevelop 等）的版本与功能、WebGL/WebAssembly 与浏览器能力、网络同步与性能方案。引擎商的公司经营归行业，用引擎做的游戏归新游。" },
  { key: "tip", tagColor: "green", label: "教程", section: "技巧与观点", guide: "读者可以照着使用的方法、引擎用法、变现与买量实践、开发复盘与技术讲解。重点是可复用的做法；单纯发布工具归技术，只有态度和预测而无做法归观点。", commentary: true },
  { key: "opinion", tagColor: "purple", label: "观点", section: "技巧与观点", guide: "重点是作者的解释、判断、主张、预测、评论或访谈观点。讨论市场不自动归行业，作者是名人不自动归观点。", commentary: true },
] as const satisfies ReadonlyArray<{ key: string; tagColor: string; label: string; feedLabel?: string; section: string; guide: string; commentary?: true }>;

/**
 * 这个行业最受关注的一类发布（H5 游戏生态是新游上线）：日报报头的“N 款新游”、改分类后修订已出的报告都按它数。
 * category 是类别，tag 是标签，两者都对上才算；unit 接在数字后面。
 * 没有这样一类的行业设成 null，报头就不显示这个数。
 */
export const RELEASE: { category: string; tag: string; unit: string } | null = { category: "new-games", tag: "新游上线", unit: "款新游" };

/** 周报月报的总述可以直接写、不必在报道里找到出处的行业通用词（小写）。站名会自动算进去。 */
export const PLAIN_TERMS: readonly string[] = ["h5", "html5", "web", "webgl", "wasm", "io", "pvp", "ceo", "ipo", "mau", "dau"];

/**
 * 内容理解一步给每篇资料判的“内容类型”（写在 prompts/content-understanding.md 里，改了类型要同步改那份提示词）。
 * 评分提示词（prompts/selection-score.md）按类型给五个维度不同的权重。
 */
export const ITEM_TYPES = ["game_release", "platform_update", "engine_or_tool", "industry_event", "market_analysis", "opinion_analysis", "tutorial_explainer"] as const;

// ── 标签词表 ────────────────────────────────────────────────────────────────────────────

/** 每篇资料的第一个标签必须是这些“分类标签”之一。 */
export const CATEGORY_TAGS = [
  "新游上线", "游戏更新", "平台动态", "行业动态", "政策/监管", "市场/数据", "技术/引擎", "开发工具", "教程/实践", "现象/趋势", "观点评论",
  "非游戏/通用工具", "其他",
] as const;

/** 可选的主题标签。 */
export const TOPIC_TAGS = [
  "休闲游戏", "超休闲", "独立游戏", "IO游戏", "多人在线", "3D", "2D", "像素", "WebGL", "WebAssembly", "Unity", "Godot", "Construct", "GDevelop", "移动端适配", "变现/广告", "运营/社区", "AI+游戏",
] as const;

/** 可选的实体标签（公司、机构、平台）。 */
export const ENTITY_TAGS = ["Poki", "CrazyGames", "itch.io", "Newgrounds", "Yandex Games", "Voodoo", "Unity", "Godot", "Construct", "GDevelop"] as const;

/** 模型常写的近义词，统一成词表里的写法。 */
export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  "教程/玩法": "教程/实践", "技巧/最佳实践": "教程/实践", "合作/生态": "行业动态", "融资/收购": "行业动态", "公司动态": "行业动态",
  合作: "行业动态", 生态: "行业动态", 融资: "行业动态", 收购: "行业动态", 投资: "行业动态", 并购: "行业动态",
  政策: "政策/监管", 监管: "政策/监管", 法规: "政策/监管",
  版号: "政策/监管", 上线: "新游上线", 发布: "新游上线", 新游: "新游上线", 新游戏: "新游上线",
  更新: "游戏更新", 版本: "游戏更新", 停运: "游戏更新", 下架: "游戏更新",
  平台: "平台动态", 渠道: "平台动态", 分发: "平台动态", 政策调整: "平台动态",
  趋势: "现象/趋势", 现象: "现象/趋势", 观点: "观点评论", 评论: "观点评论", 评论分析: "观点评论",
  引擎: "技术/引擎", webgl: "技术/引擎", wasm: "技术/引擎", webassembly: "技术/引擎", 性能: "技术/引擎",
  工具: "开发工具", 引擎发布: "技术/引擎",
  市场数据: "市场/数据", 数据: "市场/数据", 用户数据: "市场/数据", 报告: "市场/数据",
  教程: "教程/实践", 指南: "教程/实践", 技巧: "教程/实践", 最佳实践: "教程/实践", 实践: "教程/实践", 复盘: "教程/实践",
  休闲: "休闲游戏", 超休闲: "超休闲", 独立: "独立游戏", 独立游戏开发: "独立游戏", 多人: "多人在线", 联机: "多人在线",
  非游戏: "非游戏/通用工具", "non-game": "非游戏/通用工具", 通用工具: "非游戏/通用工具",
  行业: "行业动态", 动态: "行业动态",
};

/** 网页前端展示的标签名：把内部斜杠写法换成自然短词，null 表示不对读者展示（存储、接口与后台仍保留原标签）。 */
export const TAG_DISPLAY: Readonly<Record<string, string | null>> = {
  "政策/监管": "政策",
  "市场/数据": "市场",
  "技术/引擎": "技术",
  "教程/实践": "教程",
  "现象/趋势": "趋势",
  "变现/广告": "变现",
  "运营/社区": "运营",
  "非游戏/通用工具": null,
};

// ── 公司与主体 ──────────────────────────────────────────────────────────────────────────

/**
 * 公司主题：id → 显示名、卡片上显示的标签（null 表示只用 entity:<id> 归类）、别名。
 * aliases 给结构抽取模型看；orgNames 是这家公司发消息时开头用的组织名（公司、团队），
 * 在它自己的主题页上读者知道说的是谁，可以省去；otherNames 是公司的其他称呼（官方账号名、子品牌）。
 * 所有这些名字都用来认出说的是哪家公司，比如把事实的主体对到发布方。
 */
export const ENTITIES: Record<string, { name: string; displayTag: string | null; aliases: string[]; orgNames?: string[]; otherNames?: string[] }> = {
  poki: { name: "Poki", displayTag: "Poki", aliases: ["Poki"], orgNames: ["Poki", "Poki B.V."], otherNames: ["Poki for Developers"] },
  crazygames: { name: "CrazyGames", displayTag: "CrazyGames", aliases: ["CrazyGames", "Crazy Games"], orgNames: ["CrazyGames"], otherNames: ["CrazyGames Developers"] },
  "itch-io": { name: "itch.io", displayTag: "itch.io", aliases: ["itch.io", "itch"], orgNames: ["itch.io", "itch"], otherNames: ["itchio"] },
  newgrounds: { name: "Newgrounds", displayTag: null, aliases: ["Newgrounds"], orgNames: ["Newgrounds"] },
  "yandex-games": { name: "Yandex Games", displayTag: null, aliases: ["Yandex Games", "Яндекс Игры"], orgNames: ["Yandex", "Yandex Games"] },
  voodoo: { name: "Voodoo", displayTag: null, aliases: ["Voodoo"], orgNames: ["Voodoo"], otherNames: ["Voodoo Originals"] },
  unity: { name: "Unity", displayTag: "Unity", aliases: ["Unity", "Unity WebGL"], orgNames: ["Unity Technologies", "Unity"] },
  godot: { name: "Godot", displayTag: "Godot", aliases: ["Godot", "Godot Engine"], orgNames: ["Godot Engine", "Godot Foundation"] },
  construct: { name: "Construct", displayTag: null, aliases: ["Construct 3", "Construct", "Scirra"], orgNames: ["Scirra", "Construct"] },
  gdevelop: { name: "GDevelop", displayTag: null, aliases: ["GDevelop"], orgNames: ["GDevelop", "GDevelop SAS"] },
  gamepix: { name: "GamePix", displayTag: null, aliases: ["GamePix"], orgNames: ["GamePix"] },
  gamemonetize: { name: "GameMonetize", displayTag: null, aliases: ["GameMonetize", "Game Monetize"], orgNames: ["GameMonetize"] },
};

/**
 * 身份词典：摘要和标题里出现的公司，必须在原文里也出现过，否则退回原标题、丢掉摘要（防止模型张冠李戴）。
 * 行业没有这个问题时可以留空数组。
 */
export const IDENTITY_LEXICON: ReadonlyArray<{ id: string; name: string; patterns: RegExp[] }> = [
  { id: "poki", name: "Poki", patterns: [/\bpoki\b/i] },
  { id: "crazygames", name: "CrazyGames", patterns: [/crazy\s?games/i] },
  { id: "itch-io", name: "itch.io", patterns: [/itch\.io|\bitchio\b/i] },
  { id: "newgrounds", name: "Newgrounds", patterns: [/newgrounds/i] },
  { id: "yandex-games", name: "Yandex Games", patterns: [/yandex/i] },
  { id: "voodoo", name: "Voodoo", patterns: [/\bvoodoo\b/i] },
  { id: "unity", name: "Unity", patterns: [/\bunity\b/i] },
  { id: "godot", name: "Godot", patterns: [/\bgodot\b/i] },
  { id: "construct", name: "Construct", patterns: [/construct\s?3?\b|\bscirra\b/i] },
  { id: "gdevelop", name: "GDevelop", patterns: [/gdevelop/i] },
  { id: "gamepix", name: "GamePix", patterns: [/gamepix/i] },
  { id: "gamemonetize", name: "GameMonetize", patterns: [/gamemonetize/i] },
];

/** 这些域名上的文章，发布方就是对应的公司（托管平台如 GitHub、itch.io 不算开发者主体之外的文章）。 */
export const PUBLISHER_DOMAINS: ReadonlyArray<{ entityId: string; domains: readonly string[] }> = [
  { entityId: "poki", domains: ["poki.com"] },
  { entityId: "crazygames", domains: ["crazygames.com"] },
  { entityId: "itch-io", domains: ["itch.io"] },
  { entityId: "newgrounds", domains: ["newgrounds.com"] },
  { entityId: "yandex-games", domains: ["yandex.com", "yandex.com games"] },
  { entityId: "voodoo", domains: ["voodoo.io"] },
  { entityId: "unity", domains: ["unity.com", "unity3d.com"] },
  { entityId: "godot", domains: ["godotengine.org"] },
  { entityId: "construct", domains: ["construct.net"] },
  { entityId: "gdevelop", domains: ["gdevelop.io"] },
  { entityId: "gamepix", domains: ["gamepix.com"] },
  { entityId: "gamemonetize", domains: ["gamemonetize.com"] },
];

/** 原文里的这些写法也算提到了对应公司。 */
export const IDENTITY_CONTEXT_ALIASES: ReadonlyArray<{ entityId: string; pattern: RegExp }> = [
  { entityId: "itch-io", pattern: /@itchio\b/i },
  { entityId: "godot", pattern: /@godotengine\b/i },
];
