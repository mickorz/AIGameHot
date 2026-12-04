// 按榜单 section 提取排名：h3 标题 → 父级 section 容器 → 容器内按文档流顺序的游戏卡片
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = process.argv[2];
const file = arg ?? join(HERE, "samples", readdirSync(join(HERE, "samples")).filter(f => f.endsWith("home.html")).sort().at(-1));
const $ = cheerio.load(readFileSync(file, "utf8"));
const stamp = file.match(/(\d{12})/)?.[1] ?? "unknown";

const boards = {};

// 每个 h3 榜单标题：向上找包含 /game/ 链接的容器
$("h3").each((i, el) => {
  const text = $(el).text().trim();
  if (!/^(trending now|top growth|new)$/i.test(text)) return;
  let section = $(el).parent();
  let hops = 0;
  while (section.length && hops < 8 && section.find("a[href^='/game/']").length < 5) {
    section = section.parent();
    hops++;
  }
  const sectionClass = (section.attr("class") ?? "").slice(0, 60);
  // section 内按文档流顺序取首个链接的 slug 与名称（卡片可能含 2+ 链接指向同一游戏）
  const seen = new Map();
  section.find("a[href^='/game/']").each((j, a) => {
    const href = $(a).attr("href");
    if (seen.has(href)) return;
    // 卡片名：链接文本或 img alt
    const name = $(a).text().trim() || $(a).find("img").attr("alt")?.trim() || "";
    seen.set(href, { rank: seen.size + 1, slug: href.replace("/game/", ""), name: name.slice(0, 80) });
  });
  boards[text] = { sectionClass, hopsToSection: hops, games: [...seen.values()] };
});

// 校验输出：每榜单条数、名称空缺率
const summary = {};
for (const [board, data] of Object.entries(boards)) {
  const emptyNames = data.games.filter(g => !g.name).length;
  summary[board] = { sectionClass: data.sectionClass, 条数: data.games.length, 名称空缺: emptyNames, 前5: data.games.slice(0, 5) };
}
console.log(JSON.stringify(summary, null, 1));
writeFileSync(join(HERE, "out", `rankings-${stamp}.json`), JSON.stringify({ capturedAt: new Date().toISOString(), boards }, null, 2));
console.log("输出: out/rankings-" + stamp + ".json");
