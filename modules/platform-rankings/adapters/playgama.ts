// Playgama adapter：抓首页 SSR HTML，按 h3 榜单标题锚点解析 Top/HOT/New 等榜单。
// 解析策略来自 P0 PoC（dev-examples/playgama-rankings-poc/）：h3 是榜单标题锚点，向上找
// 含 ≥5 个游戏链接的 section 容器，容器内文档流顺序即排名。锚点配置来自 ranking_boards.config，
// 页面改版时后台调整锚点即可，不改代码。
import { createHash } from "node:crypto";
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import * as cheerio from "cheerio";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const PLAYGAMA_PLATFORM = "playgama";
const PLAYGAMA_HOME = "https://playgama.com/";

/** Playgama 每个榜单的解析配置（ranking_boards.config 的形状）。 */
export interface PlaygamaBoardConfig {
  /** h3 榜单标题锚点（精确匹配，忽略大小写），如 "Trending now"。 */
  anchor: string;
}

/** 平台默认榜单（首次自动登记；后台仍可改配置或停用）。 */
export const PLAYGAMA_DEFAULT_BOARDS: Record<string, PlaygamaBoardConfig & { title: string }> = {
  trending: { title: "Trending now", anchor: "Trending now" },
  top_growth: { title: "Top Growth", anchor: "Top Growth" },
  new: { title: "New", anchor: "New" },
};

/** 抓首页并解析全部榜单。一个榜单解析不出条目时不出现在结果里（不生成空快照）。 */
export async function capturePlaygamaBoards(boardConfigs: Record<string, PlaygamaBoardConfig>): Promise<BoardCapture> {
  const res = await guardedFetch(PLAYGAMA_HOME, { headers: { "accept-language": "en" }, timeoutMs: 40_000 });
  if (res.status !== 200) throw new Error(`playgama: HTTP ${res.status}`);
  const html = res.text();
  const capturedAt = new Date();
  const boards = parsePlaygamaBoards(html, boardConfigs);
  return { platform: PLAYGAMA_PLATFORM, boards, capturedAt, rawHtml: html };
}

/** 解析逻辑独立成纯函数，测试直接喂 HTML 样本。 */
export function parsePlaygamaBoards(html: string, boardConfigs: Record<string, PlaygamaBoardConfig>): Record<string, GameRankEntry[]> {
  const $ = cheerio.load(html);
  const boards: Record<string, GameRankEntry[]> = {};
  // 反向索引：标题锚点（小写）→ boardKey
  const byAnchor = new Map(Object.entries(boardConfigs).map(([key, cfg]) => [cfg.anchor.toLowerCase(), key]));

  $("h3").each((_, el) => {
    const anchor = $(el).text().trim().toLowerCase();
    const key = byAnchor.get(anchor);
    if (!key || boards[key]) return;
    let section = $(el).parent();
    let hops = 0;
    // 向上找包含足够游戏链接的 section 容器：榜单 section 至少是一个可见的列表。
    while (section.length && hops < 8 && section.find("a[href^='/game/']").length < 5) {
      section = section.parent();
      hops++;
    }
    if (!section.length) return;
    const seen = new Map<string, GameRankEntry>();
    section.find("a[href^='/game/']").each((__, a) => {
      const href = $(a).attr("href");
      if (!href || seen.has(href)) return; // 卡片含图/标题多个链接指向同一游戏：首个链接定序
      const img = $(a).find("img").first();
      const name = (img.attr("alt")?.trim() || $(a).text().trim()).slice(0, 120);
      const cover = img.attr("src") || img.attr("data-src") || undefined;
      seen.set(href, { externalId: href.replace("/game/", ""), name, rank: seen.size + 1, cover, metrics: { url: `https://playgama.com${href}` } });
    });
    if (seen.size > 0) boards[key] = [...seen.values()];
  });
  return boards;
}

/** 内容指纹：排序后的 slug 序列哈希。指纹相同说明榜单内容与顺序都没变。 */
export function fingerprint(entries: GameRankEntry[]): string {
  return createHash("sha256").update(entries.map(e => e.externalId).join("\n")).digest("hex").slice(0, 24);
}
