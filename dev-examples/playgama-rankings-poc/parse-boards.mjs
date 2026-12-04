// Playgama 榜单 DOM 结构探测：定位 Top/HOT/New/Trending 各 section 与游戏卡片顺序
// 用法：node parse-boards.mjs <samples/xxx-home.html>
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = process.argv[2];
const file = arg ?? join(HERE, "samples", readdirSync(join(HERE, "samples")).filter(f => f.endsWith("home.html")).sort().at(-1));
const $ = cheerio.load(readFileSync(file, "utf8"));

// 1. 找榜单 section 标题（含 Top/HOT/New/Trending 词的标题元素）
const sectionHeads = [];
$("h1,h2,h3,h4,[class*=title],[class*=heading]").each((i, el) => {
  const text = $(el).text().trim();
  if (/^(top|hot|new|trending|popular)\b/i.test(text) && text.length < 40) {
    const cls = $(el).attr("class") ?? "";
    sectionHeads.push({ tag: el.tagName, text: text.slice(0, 40), cls: cls.slice(0, 80) });
  }
});
console.log("== 榜单标题候选 ==");
console.log(JSON.stringify(sectionHeads.slice(0, 15), null, 1));

// 2. 游戏卡片：所有指向 /game/<slug> 的 a 的父容器类统计
const cardClasses = {};
$("a[href^='/game/']").each((i, el) => {
  // 找最近的块级卡片祖先（最多向上 5 层，取 class 含卡片语义或直接父层的 class）
  let up = $(el);
  for (let hop = 0; hop < 5; hop++) {
    const c = (up.attr("class") ?? "");
    if (c && /(card|item|tile|game|post|grid)/i.test(c)) {
      const key = c.split(/\s+/)[0];
      cardClasses[key] = (cardClasses[key] ?? 0) + 1;
      break;
    }
    up = up.parent();
    if (!up.length || up[0].tagName === "body") break;
  }
});
console.log("== 卡片容器类统计（按出现次数） ==");
console.log(Object.entries(cardClasses).sort((a, b) => b[1] - a[1]).slice(0, 10));

// 3. 游戏链接总数与去重数、页面顺序（文档流顺序即展示顺序的证据）
const hrefs = [];
$("a[href^='/game/']").each((i, el) => hrefs.push($(el).attr("href")));
const unique = [...new Set(hrefs)];
console.log("== 链接统计 ==");
console.log(JSON.stringify({ 链接总数: hrefs.length, 去重后: unique.length, 重复模式: "每卡片含图/标题多个链接" }));
console.log("文档流顺序前 15 个去重游戏:", unique.slice(0, 15).join(", "));
