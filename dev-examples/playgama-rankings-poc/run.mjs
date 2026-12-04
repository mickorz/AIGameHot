// Playgama 榜单每日采集 runner：抓取 → 解析三榜 → 与上一快照对比输出变化
// 每日定时执行（Windows 计划任务 07:00 北京时间），也可手动运行。
// 用法：node run.mjs
// 输出：out/rankings-<YYYYMMDDHHmm>.json（当日快照）+ stdout 变化摘要
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROXY = process.env.EGRESS_PROXY_URL ?? "";
const UA = "Mozilla/5.0 (compatible; AIGameHotBot/1.0; +https://web.aigamehot.localhost/about)";
const BOARD_KEYS = { "trending now": "trending", "top growth": "top_growth", "new": "new" };

// —— 1. 抓取 ——
mkdirSync(join(HERE, "samples"), { recursive: true });
mkdirSync(join(HERE, "out"), { recursive: true });
let agent;
if (PROXY) agent = new (await import("undici")).ProxyAgent(PROXY);
const res = await (agent ? (await import("undici")).fetch : fetch)("https://playgama.com/", {
  dispatcher: agent,
  headers: { "user-agent": UA, "accept-language": "en" },
});
if (res.status !== 200) {
  console.error(JSON.stringify({ run: "failed", status: res.status, at: new Date().toISOString() }));
  process.exit(1); // 失败不生成快照：无快照 ≠ 空榜单，不参与变化计算
}
const html = await res.text();
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").slice(0, 12);
const htmlFile = join(HERE, "samples", `${stamp}-home.html`);
writeFileSync(htmlFile, html);

// —— 2. 解析（h3 标题锚点 → 向上找含 ≥5 游戏链接的 section → 文档流顺序即排名） ——
const $ = cheerio.load(html);
const boards = {};
$("h3").each((i, el) => {
  const text = $(el).text().trim();
  const key = BOARD_KEYS[text.toLowerCase()];
  if (!key) return;
  let section = $(el).parent();
  let hops = 0;
  while (section.length && hops < 8 && section.find("a[href^='/game/']").length < 5) {
    section = section.parent();
    hops++;
  }
  const seen = new Map();
  section.find("a[href^='/game/']").each((j, a) => {
    const href = $(a).attr("href");
    if (seen.has(href)) return;
    const name = $(a).text().trim() || $(a).find("img").attr("alt")?.trim() || "";
    seen.set(href, { rank: seen.size + 1, slug: href.replace("/game/", ""), name: name.slice(0, 120) });
  });
  boards[key] = [...seen.values()];
});

const capturedAt = new Date().toISOString();
const snapshot = { platform: "playgama", capturedAt, boards };
const outFile = join(HERE, "out", `rankings-${stamp}.json`);
writeFileSync(outFile, JSON.stringify(snapshot, null, 2));

// —— 3. 与上一快照对比（变化计算原型，P1 的 compare 逻辑） ——
const previous = readdirSync(join(HERE, "out"))
  .filter(f => f.startsWith("rankings-") && f !== `rankings-${stamp}.json`)
  .sort();
let changes = null;
if (previous.length) {
  const prev = JSON.parse(readFileSync(join(HERE, "out", previous.at(-1)), "utf8"));
  changes = {};
  for (const key of Object.keys(boards)) {
    const cur = boards[key];
    const prevMap = new Map((prev.boards[key] ?? []).map(g => [g.slug, g.rank]));
    const rows = [];
    for (const g of cur) {
      const before = prevMap.get(g.slug);
      if (before === undefined) rows.push({ rank: g.rank, slug: g.slug, name: g.name, type: "new" });
      else if (before > g.rank) rows.push({ rank: g.rank, slug: g.slug, name: g.name, type: "up", from: before });
      else if (before < g.rank) rows.push({ rank: g.rank, slug: g.slug, name: g.name, type: "down", from: before });
    }
    const curSet = new Set(cur.map(g => g.slug));
    for (const [slug, rank] of prevMap) if (!curSet.has(slug)) rows.push({ slug, name: (prev.boards[key] ?? []).find(g => g.slug === slug)?.name ?? slug, type: "out", from: rank });
    // 换血率（评审公式，固定 Top N）：(新上榜 + 跌出) / (2N)
    const newCount = rows.filter(r => r.type === "new").length;
    const outCount = rows.filter(r => r.type === "out").length;
    const churn = cur.length ? Math.round(((newCount + outCount) / (2 * cur.length)) * 1000) / 10 : 0;
    changes[key] = { 上次快照: previous.at(-1), 新上榜: newCount, 跌出: outCount, 换血率: `${churn}%`, 明细: rows };
  }
}

console.log(JSON.stringify({
  run: "ok", capturedAt, html样本: htmlFile.split(/[\\/]/).pop(), 快照: outFile.split(/[\\/]/).pop(),
  榜单条数: Object.fromEntries(Object.entries(boards).map(([k, v]) => [k, v.length])),
  与上一快照对比: changes ?? "（首个快照，建立基线）",
}, null, 2));

// —— 4. 刷新榜单查看页（rankings.html，自包含可直接浏览器打开） ——
await import(`file://${join(HERE, "generate-html.mjs")}`).catch(e => console.error("html 生成失败:", e.message));
