// itch.io adapter：Top Sellers 榜（.game_cell 的 data-game_id 是官方稳定 ID）。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import * as cheerio from "cheerio";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const ITCH_PLATFORM = "itch";
const TOP_SELLERS = "https://itch.io/games/top-sellers";

export const ITCH_DEFAULT_BOARDS: Record<string, { title: string }> = {
  top_sellers: { title: "Top Sellers" },
};

/** 抓取并解析 itch.io 的 Top Sellers 榜。排序语义：平台销量榜（非每日流量榜）。 */
export async function captureItchBoards(): Promise<BoardCapture> {
  const res = await guardedFetch(TOP_SELLERS, { headers: { "accept-language": "en" }, timeoutMs: 40_000 });
  if (res.status !== 200) throw new Error(`itch.io: HTTP ${res.status}`);
  const capturedAt = new Date();
  const entries: GameRankEntry[] = [];
  const $ = cheerio.load(res.text());
  $(".game_cell").each((_, el) => {
    const externalId = $(el).attr("data-game_id");
    const link = $(el).find("a.title.game_link").first();
    const thumb = $(el).find("img").first();
    const cover = thumb.attr("data-lazy_src") || thumb.attr("src") || undefined;
    const name = link.text().trim().slice(0, 120) || $(el).find("img").first().attr("alt")?.slice(0, 120) || externalId;
    if (!externalId || !name) return;
    const genre = $(el).find(".game_genre").text().trim();
    entries.push({ externalId, name, rank: entries.length + 1, cover, tags: genre ? [genre] : undefined, metrics: { url: link.attr("href") ?? "" } });
  });
  return { platform: ITCH_PLATFORM, boards: { top_sellers: entries }, capturedAt, rawHtml: res.text() };
}
