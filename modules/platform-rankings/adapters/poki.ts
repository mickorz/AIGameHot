// Poki adapter：/en/popular 是 JS 渲染，经 ego-browser（用户本机的 ego lite）渲染后提取。
// 每次采集在 ego lite 里开一个 task space（aigamehot rankings capture: poki popular），
// 提取 /en/g/<slug> 卡片列表（文档流顺序即排名），finish 收尾。
import { parseJsonArray, runEgoScript } from "../ego-render.ts";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const POKI_PLATFORM = "poki";
const POKI_POPULAR = "https://poki.com/en/popular";

export const POKI_DEFAULT_BOARDS: Record<string, { title: string }> = {
  popular: { title: "Poki Popular" },
};

const EXTRACT_SCRIPT = `const POKI_URL = "${POKI_POPULAR}";
const task = await taskSpace("aigamehot rankings capture: poki popular");
const page = task.page("p1");
await page.goto(POKI_URL, { timeout: 45000 });
await page.waitForLoadState();
try { await page.waitForSelector("a[href^=\\"/en/g/\\"]", { timeout: 20000 }); } catch {}
await page.waitForTimeout(2000);
const games = await page.evaluate(() => {
  const out = [];
  const seen = new Set();
  for (const a of document.querySelectorAll("a[href^=\\"/en/g/\\"]")) {
    const m = /^\\/en\\/g\\/([a-z0-9-]+)/.exec(a.getAttribute("href") || "");
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const name = (a.getAttribute("title") || a.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 120);
    const img = a.querySelector("img");
    const cover = img ? (img.getAttribute("src") || img.getAttribute("data-src")) : null;
    if (name) out.push({ slug: m[1], name, cover });
  }
  return out;
});
await task.finish({ keep: [] });
console.log(JSON.stringify(games));`;

/** Poki 游戏页地址形态：https://poki.com/en/g/<slug>（slug 同时是稳定标识）。 */
export async function capturePokiBoards(): Promise<BoardCapture> {
  const stdout = await runEgoScript(EXTRACT_SCRIPT);
  const games = parseJsonArray(stdout) as Array<{ slug: string; name: string; cover?: string | null }>;
  if (games.length === 0) throw new Error("poki: no game links found on the rendered popular page");
  const capturedAt = new Date();
  const entries: GameRankEntry[] = games.map((g, i) => ({
    externalId: g.slug,
    name: g.name,
    rank: i + 1,
    cover: g.cover ?? undefined,
    metrics: { url: `https://poki.com/en/g/${g.slug}` },
  }));
  return { platform: POKI_PLATFORM, boards: { popular: entries }, capturedAt };
}

