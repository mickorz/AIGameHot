// AppBrain Game Stats adapter：gamestats.appbrain.com 的行业聚合视图（15 个网页游戏门户的每日统计）。
// 抓首页的三个区块：门户首页精选（Featured on homepages）、上升趋势（Taking off）、新发布（New releases）。
// 这些是跨门户聚合实体，不是我们库里某个门户的原生游戏——当作独立 platform="gamestats" 接入，
// 数据来源是 AppBrain 的公开 SSR 页面，每日一次低频抓取（robots 禁止其 /api/ 与 /img/，均不触碰）。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import * as cheerio from "cheerio";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const GAMESTATS_PLATFORM = "gamestats";
const GAMESTATS_HOME = "https://gamestats.appbrain.com/";

export const GAMESTATS_DEFAULT_BOARDS: Record<string, { title: string }> = {
  featured: { title: "GameStats 门户首页精选" },
  trending: { title: "GameStats 上升趋势" },
  new: { title: "GameStats 新发布" },
};

/** 首页某 h2 区块下的游戏卡片（向上找含足够链接的 grid 容器）。解析独立成纯函数便于测试。 */
export function parseGamestatsSection(html: string, titlePart: string): GameRankEntry[] {
  const $ = cheerio.load(html);
  const entries: GameRankEntry[] = [];
  const seen = new Set<string>();
  $("h2").each((_, el) => {
    const title = $(el).text().trim();
    if (!title.includes(titlePart)) return;
    let section = $(el).parent();
    let hops = 0;
    // 向上找含足够游戏卡片的 grid 容器（与 playgama 同法）。
    while (section.length && hops < 8 && section.find("div.grid a[href^='/games/']").length < 4) {
      section = section.parent();
      hops++;
    }
    if (!section.length) return;
    section.find("a[href^='/games/']").each((__, a) => {
      const slug = ($(a).attr("href") ?? "").replace("/games/", "").replace(/\//g, "");
      if (!slug || seen.has(slug)) return;
      seen.add(slug);
      const name = $(a).find("h3").first().text().trim().slice(0, 120);
      if (!name) return;
      entries.push({ externalId: slug, name, rank: entries.length + 1, metrics: { url: `https://gamestats.appbrain.com/games/${slug}` } });
    });
  });
    return entries;
}

export async function captureGamestatsBoards(): Promise<BoardCapture> {
  const res = await guardedFetch(GAMESTATS_HOME, { timeoutMs: 40_000, headers: { "accept-language": "en" } });
  if (res.status !== 200) throw new Error(`gamestats: HTTP ${res.status}`);
  const boards: Record<string, GameRankEntry[]> = {
    featured: parseGamestatsSection(res.text(), "Featured on homepages"),
    trending: parseGamestatsSection(res.text(), "Taking off"),
    new: parseGamestatsSection(res.text(), "New releases"),
  };
  const parsed = Object.fromEntries(Object.entries(boards).filter(([, v]) => v.length > 0));
  if (Object.keys(parsed).length === 0) throw new Error("gamestats: no sections parsed");
  const capturedAt = new Date();
  return { platform: GAMESTATS_PLATFORM, boards: parsed, capturedAt };
}
