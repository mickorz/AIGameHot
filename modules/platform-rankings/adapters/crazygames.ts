// CrazyGames adapter：/hot 榜（过去 24 小时热度榜）是 JS 渲染，经 ego-browser 渲染后提取。
// 页面对自动化探测敏感（部分路由渲染不出内容），/hot 的网格容器在正常浏览下稳定出榜。
// 游戏名页面卡片不携带文本，先用 slug（连字符转空格）作为名称。
import { parseJsonArray, runEgoScript } from "../ego-render.ts";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const CRAZYGAMES_PLATFORM = "crazygames";
const CRAZYGAMES_HOT = "https://www.crazygames.com/hot";

export const CRAZYGAMES_DEFAULT_BOARDS: Record<string, { title: string }> = {
  hot: { title: "CrazyGames HOT（24h 热度）" },
};

const EXTRACT_SCRIPT = `const CG_URL = "${CRAZYGAMES_HOT}";
const task = await taskSpace("aigamehot rankings capture: crazygames hot");
const page = task.page("p1");
await page.goto(CG_URL, { timeout: 45000 });
await page.waitForLoadState();
try { await page.waitForSelector("[class*=\\"GameGrid_gameContainer\\"]", { timeout: 20000 }); } catch {}
await page.waitForTimeout(3000);
const games = await page.evaluate(() => {
  const grid = document.querySelector("[class*=\\"GameGrid_gameContainer\\"]");
  if (!grid) return [];
  const out = [];
  const seen = new Set();
  for (const a of grid.querySelectorAll("a[href]")) {
    const m = /\\/game\\/([a-z0-9-]+)/.exec(a.getAttribute("href") || "");
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const img = a.querySelector("img");
    const name = (img ? img.getAttribute("alt") : "") || (a.getAttribute("title") || "") || m[1].replace(/-/g, " ");
    const cover = img ? (img.getAttribute("src") || img.getAttribute("data-src")) : null;
    out.push({ slug: m[1], name: name.trim().slice(0, 120), cover });
    if (out.length >= 20) break;
  }
  return out;
});
await task.finish({ keep: [] });
console.log(JSON.stringify(games));`;

/** CrazyGames HOT 榜：游戏页地址 https://www.crazygames.com/game/<slug>（slug 是稳定标识）。 */
export async function captureCrazygamesBoards(): Promise<BoardCapture> {
  const stdout = await runEgoScript(EXTRACT_SCRIPT);
  const games = parseJsonArray(stdout) as Array<{ slug: string; name: string; cover?: string | null }>;
  if (games.length === 0) throw new Error("crazygames: no games found on the rendered hot page");
  const capturedAt = new Date();
  const entries: GameRankEntry[] = games.map((g, i) => ({
    externalId: g.slug,
    name: g.name,
    rank: i + 1,
    cover: g.cover ?? undefined,
    metrics: { url: `https://www.crazygames.com/game/${g.slug}` },
  }));
  return { platform: CRAZYGAMES_PLATFORM, boards: { hot: entries }, capturedAt };
}
