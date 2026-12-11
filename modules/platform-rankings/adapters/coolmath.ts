// Coolmath Games adapter：Cloudflare 防护（直抓 403），经 ego-browser 渲染后提取。
// 首页两个区块：New This Week 与 Featured，卡片是绝对链接 /N-<slug>，名称在 img alt
// （带 "Image loaded successfully: " 前缀要剥掉）。
import { runEgoScript } from "../ego-render.ts";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const COOLMATH_PLATFORM = "coolmath";

export const COOLMATH_DEFAULT_BOARDS: Record<string, { title: string }> = {
  new: { title: "Coolmath 本周新品" },
  featured: { title: "Coolmath 精选" },
};

const CM = "https://www.coolmathgames.com";
/** 生成 ego-browser 提取脚本（导出便于调试）。 */
export const extractCoolmathScript = () => `const COOLMATH_HOME = "${CM}";
const task = await taskSpace("aigamehot rankings capture: coolmath");
const page = task.page("p1");
try { await page.goto(COOLMATH_HOME, { timeout: 45000 }); } catch (e) {}
await page.waitForLoadState();
await page.waitForTimeout(6000);
const boards = await page.evaluate(() => {
  const read = (title) => {
    const h = [...document.querySelectorAll("h2,h3")].find(x => x.textContent?.trim() === title);
    if (!h) return [];
    const section = h.closest("section,div");
    const seen = new Set();
    const out = [];
    for (const a of section.querySelectorAll("a[href]")) {
      const path = a.pathname || "";
      const seg = path.split("/")[1] || "";
      const head = seg.split("-")[0];
      const isNumericId = head.length > 0 && [...head].every(ch => ch >= "0" && ch <= "9");
      const slug = isNumericId && seg.includes("-") ? seg : null;
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const img = a.querySelector("img");
      const name = (img?.getAttribute("alt") || a.textContent || "").trim().replace(/^Image loaded successfully: /, "").slice(0, 120);
      if (!name) continue;
      out.push({ slug, name, cover: img?.getAttribute("src") });
    }
    return out;
  };
  return { new: read("New This Week"), featured: read("Featured") };
});
await task.finish({ keep: [] });
console.log(JSON.stringify(boards));`;

export async function captureCoolmathBoards(): Promise<BoardCapture> {
  const raw = await (async () => {
    const merged = await runEgoScript(extractCoolmathScript());
    const begin = merged.indexOf('{"new"');
    if (begin < 0) throw new Error(`coolmath: no JSON object in output: ${merged.slice(0, 200)}`);
    return JSON.parse(merged.slice(begin)) as unknown as Record<string, Array<{ slug: string; name: string; cover?: string }>>;
  })();
  const boards: Record<string, GameRankEntry[]> = {};
  for (const [key, games] of Object.entries(raw)) {
    if (!games?.length) continue;
    boards[key] = games.map((g, i) => ({
      externalId: g.slug, name: g.name, rank: i + 1, cover: g.cover,
      metrics: { url: `${CM}/${g.slug}` },
    }));
  }
  if (!Object.keys(boards).length) throw new Error("coolmath: no sections parsed");
  const capturedAt = new Date();
  return { platform: COOLMATH_PLATFORM, boards, capturedAt };
}
