// Studio Ziver adapter：studioziver.com 每天推出一款小游戏（Day 001 起）。
// 首页 SSR 完整（35KB，31 个 /games/day-NNN/ 链接），HTTP 直抓即可。
// 排名语义：Day 编号倒序 = 最新游戏在前（同 Top Sellers 的"最新优先"排序）。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import * as cheerio from "cheerio";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const STUDIOZIVER_PLATFORM = "studioziver";
const STUDIOZIVER_HOME = "https://studioziver.com/";

export const STUDIOZIVER_DEFAULT_BOARDS: Record<string, { title: string }> = {
  daily_games: { title: "Studio Ziver 每日游戏" },
};

export async function captureStudioziverBoards(): Promise<BoardCapture> {
  const res = await guardedFetch(STUDIOZIVER_HOME, { headers: { "accept-language": "en,ja" }, timeoutMs: 40_000 });
  if (res.status !== 200) throw new Error(`studioziver: HTTP ${res.status}`);
  const capturedAt = new Date();
  const $ = cheerio.load(res.text());
  const entries: GameRankEntry[] = [];
  const seen = new Set<string>();
  // 按文档流顺序：最新 Day 在前 = 排名 1
  $("a[href^='/games/']").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    const slug = href.replace(/^\/games\//, "").replace(/\/$/, "");
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    const name = ($(el).find("img").first().attr("alt") || $(el).text().trim() || slug).slice(0, 120);
    entries.push({ externalId: slug, name, rank: entries.length + 1, metrics: { url: `https://studioziver.com${href}` } });
  });
  if (entries.length === 0) throw new Error("studioziver: no game links found");
  return { platform: STUDIOZIVER_PLATFORM, boards: { daily_games: entries }, capturedAt };
}
