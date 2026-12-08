// 从 out/ 的快照 JSON 生成自包含的榜单查看页（rankings.html）
// 每个：榜单今日排名 + 与上一快照的变化标记 + 游戏位置历史矩阵
// 用法：node generate-html.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const snaps = readdirSync(join(HERE, "out"))
  .filter(f => /^rankings-\d{12}\.json$/.test(f))
  .sort()
  .map(f => JSON.parse(readFileSync(join(HERE, "out", f), "utf8")));

if (snaps.length === 0) { console.error("out/ 无快照"); process.exit(1); }
const latest = snaps.at(-1);
const prev = snaps.length > 1 ? snaps.at(-2) : null;

const BOARD_LABEL = { trending: "Trending 榜", top_growth: "Top Growth 榜", new: "New 榜" };

// 位置历史：slug → { name, [快照序] → 排名 }
const history = new Map();
snaps.forEach((s, si) => {
  for (const [key, games] of Object.entries(s.boards)) {
    for (const g of games) {
      const h = history.get(g.slug) ?? { name: g.name, board: key, positions: [] };
      h.positions[si] = g.rank;
      if (g.name) h.name = g.name;
      history.set(g.slug, h);
    }
  }
});

// 变化标记（最新 vs 上一快照）
function delta(slug, boardKey) {
  if (!prev) return "";
  const before = prev.boards[boardKey]?.find(g => g.slug === slug);
  const now = latest.boards[boardKey]?.find(g => g.slug === slug);
  if (!now && before) return `<span class="tag out">跌出</span>`;
  if (now && !before) return `<span class="tag new">NEW</span>`;
  if (now && before) {
    const d = before.rank - now.rank;
    if (d > 0) return `<span class="tag up">↑${d}</span>`;
    if (d < 0) return `<span class="tag down">↓${-d}</span>`;
    return `<span class="tag same">—</span>`;
  }
  return "";
}

function boardTable(key) {
  const games = latest.boards[key] ?? [];
  const si = snaps.length - 1;
  const rows = games.map(g => {
    const h = history.get(g.slug);
    const posCells = h.positions.map((p, idx) => {
      const d = idx > 0 && p && h.positions[idx - 1] ? h.positions[idx - 1] - p : null;
      const cls = d === null ? "" : d > 0 ? "up" : d < 0 ? "down" : "same";
      const arrow = d > 0 ? "↑" : d < 0 ? "↓" : "";
      return `<td class="${cls}">${p ?? "—"}${arrow ? `<small>${arrow}${Math.abs(d)}</small>` : ""}</td>`;
    }).join("");
    return `<tr><td class="rank">${g.rank}</td><td>${g.name}</td><td class="slug">${g.slug}</td>${posCells}${delta(g.slug, key) ? "" : ""}</tr>`;
  }).join("\n");
  const heads = snaps.map((s, i) => `<th>${s.capturedAt.slice(5, 16).replace("T", " ")}</th>`).join("");
  return `<h2>${BOARD_LABEL[key] ?? key} <small>（${games.length} 款）</small></h2>
<table><thead><tr><th>#</th><th>游戏</th><th>slug</th>${heads}<th>变化</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const ts = new Date(latest.capturedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>Playgama 榜单追踪 · AIGameHot</title>
<style>
  body { font-family: "Segoe UI", "Microsoft YaHei", sans-serif; margin: 24px auto; max-width: 1100px; color: #1a1a2e; background: #f6f7fb; }
  h1 { font-size: 22px; } h2 { font-size: 17px; margin-top: 32px; border-left: 4px solid #4f6df5; padding-left: 10px; }
  h2 small { color: #888; font-weight: normal; }
  table { border-collapse: collapse; width: 100%; background: #fff; font-size: 13px; }
  th, td { border: 1px solid #e3e5ee; padding: 6px 10px; text-align: left; }
  th { background: #eef1fb; position: sticky; top: 0; }
  td.rank { font-weight: 700; color: #4f6df5; width: 34px; text-align: center; }
  td.slug { color: #999; font-family: Consolas, monospace; font-size: 11px; }
  td.up small { color: #1a9e55; } td.down small { color: #d64545; }
  .tag { padding: 1px 8px; border-radius: 10px; font-size: 12px; }
  .tag.new { background: #e2f5ea; color: #1a9e55; } .tag.up { background: #e2f5ea; color: #1a9e55; }
  .tag.down { background: #fdeaea; color: #d64545; } .tag.out { background: #fdeaea; color: #d64545; }
  .tag.same { color: #bbb; }
  .meta { color: #666; font-size: 13px; }
</style></head><body>
<h1>Playgama 榜单追踪</h1>
<p class="meta">快照 ${snaps.length} 份 · 最新采集 ${ts}（北京时间） · 数据来源 playgama.com 首页 SSR 解析</p>
${boardTable("trending")}
${boardTable("top_growth")}
${boardTable("new")}
<p class="meta">变化列：最新快照 vs 上一快照。历史列：每次快照的排名（↑/↓ 相对前一次）。</p>
</body></html>`;

writeFileSync(join(HERE, "rankings.html"), html);
console.log(`生成 ${join(HERE, "rankings.html")}（快照 ${snaps.length} 份，${latest.capturedAt}）`);
