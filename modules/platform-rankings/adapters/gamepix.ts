// GamePix adapter：JS/Cloudflare 防护（直抓 403），经 ego-browser 渲染后提取。
// 榜单：trending（/trending 约 72 款，平台热度序）与 new（/new）。卡片是 /play/<slug> 链接 + img alt 名称。
import { parseJsonArray, runEgoScript } from "../ego-render.ts";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const GAMEPIX_PLATFORM = "gamepix";

export const GAMEPIX_DEFAULT_BOARDS: Record<string, { title: string }> = {
  trending: { title: "GamePix 热门" },
  new: { title: "GamePix 新游戏" },
};

/** 生成 ego-browser 提取脚本（导出便于测试与调试）。 */
export const extractGamepixScript = (url: string) => `const GAMEPIX_URL = "${url}";
const task = await taskSpace("aigamehot rankings capture: gamepix");
const page = task.page("p1");
try { await page.goto(GAMEPIX_URL, { timeout: 45000 }); } catch (e) {}
await page.waitForLoadState();
try { await page.waitForSelector("a[href*=\\"/play/\\"]", { timeout: 20000 }); } catch {}
await page.waitForTimeout(3000);
const games = await page.evaluate(() => {
  const seen = new Set();
  const out = [];
  for (const a of document.querySelectorAll("a[href*=\\"/play/\\"]")) {
    const raw = (a.getAttribute("href") || "").split("/play/")[1] ?? "";
    const slug = raw.endsWith("/") ? raw.slice(0, -1) : raw;
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const img = a.querySelector("img");
    const name = (img?.getAttribute("alt") || a.textContent || "").trim().slice(0, 120);
    if (!name) continue;
    out.push({ slug, name, cover: img?.getAttribute("src")?.split("?")[0] });
  }
  return out;
});
await task.finish({ keep: [] });
console.log(JSON.stringify(games));`;

export async function captureGamepixBoards(): Promise<BoardCapture> {
  const boards: Record<string, { slug: string; name: string; cover?: string }[]> = {};
  for (const [key, path] of [["trending", "https://www.gamepix.com/trending"], ["new", "https://www.gamepix.com/new"]] as const) {
    const games = parseJsonArray(await runEgoScript(extractGamepixScript(path))) as Array<{ slug: string; name: string; cover?: string }>;
    if (games.length) boards[key] = games;
  }
  if (!boards.trending && !boards.new) throw new Error("gamepix: no game links found");
  const capturedAt = new Date();
  const out: Record<string, GameRankEntry[]> = {};
  for (const [key, games] of Object.entries(boards)) {
    out[key] = games.map((g, i) => ({
      externalId: g.slug, name: g.name, rank: i + 1, cover: g.cover,
      metrics: { url: `https://www.gamepix.com/play/${g.slug}` },
    }));
  }
  return { platform: GAMEPIX_PLATFORM, boards: out, capturedAt };
}
