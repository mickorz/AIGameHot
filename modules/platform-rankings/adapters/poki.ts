// Poki adapter：/en/popular 榜是 JS 渲染，经 Jina Reader（付费，走回执与预算）拿渲染后的 HTML。
// 未配置 JINA_API_KEY 时抛出明确错误：先在 .env 配置，再在后台启用该榜单。
import { jinaRead, JINA_PREFIX } from "@aihot/backend/providers/jina";
import * as cheerio from "cheerio";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const POKI_PLATFORM = "poki";
const POKI_POPULAR = "https://poki.com/en/popular";

export const POKI_DEFAULT_BOARDS: Record<string, { title: string }> = {
  popular: { title: "Poki Popular" },
};

/** Poki 游戏页的地址形态：https://poki.com/<slug>（slug 同时是稳定标识）。 */
export async function capturePokiBoards(): Promise<BoardCapture> {
  const { raw } = await jinaRead(POKI_POPULAR, { purpose: "rankings_capture", subject: "poki", format: "html" });
  const capturedAt = new Date();
  const $ = cheerio.load(raw);
  const entries: GameRankEntry[] = [];
  const seen = new Set<string>();
  // 渲染后的 popular 页：指向单段游戏地址 /<slug> 的卡片链接，按文档流顺序即排名。
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    const m = /^\/([a-z0-9][a-z0-9-]{1,60})\/?$/.exec(href);
    if (!m || seen.has(m[1]!)) return;
    // 排除非游戏页面（导航与政策页是这些固定词）。
    if (/^(about|terms|privacy|jobs|press|developers|parents|blog|popular|new|multiplayer|shooting|imported)$/i.test(m[1]!)) return;
    seen.add(m[1]!);
    const name = ($(el).attr("title") || $(el).text().trim() || m[1]!).slice(0, 120);
    entries.push({ externalId: m[1]!, name, rank: entries.length + 1, metrics: { url: `https://poki.com/${m[1]}` } });
  });
  if (entries.length === 0) throw new Error("poki: no game links found in the rendered popular page");
  return { platform: POKI_PLATFORM, boards: { popular: entries }, capturedAt };
}

/** Poki 榜单地址是否配置为 Jina 渲染读取（board config.url 以 JINA_PREFIX 开头时成立）。 */
export function pokiViaJina(url: string): boolean {
  return url.startsWith(JINA_PREFIX) || url === POKI_POPULAR;
}

