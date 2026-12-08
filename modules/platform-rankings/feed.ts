// 榜单 RSS：/feed/rankings.xml —— 每个启用的榜单一条条目（当日 Top 10 与变化摘要）。
import { escapeXml } from "@aihot/backend/lib/text";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { config } from "@aihot/backend/config";
import { sql } from "@aihot/backend/db";
import { loadRankingsPage } from "./api-data.ts";

function escapeDate(iso: string): string {
  return new Date(iso).toUTCString();
}

function boardItem(board: { key: string; title: string; capturedAt: string; entries: Array<{ rank: number; name: string; slug: string; change: { type: string; amount: number; from?: number } | null }> }): string {
  const captured = new Date(board.capturedAt);
    const dateLabel = `${beijingDate(captured).slice(5).replace("-", "/")} ${beijingTime(captured)}`;
  const changes = board.entries.filter(e => e.change && e.change.type !== "out");
  const changeSummary = changes.length
    ? `变化：${changes.slice(0, 5).map(e => {
        const c = e.change!;
        if (c.type === "new") return `${e.name} 新上榜`;
        if (c.type === "up") return `${e.name} 升至第 ${e.rank}（原第 ${c.from}）`;
        if (c.type === "down") return `${e.name} 降至第 ${e.rank}`;
        return `${e.name}`;
      }).join("；")}${changes.length > 5 ? ` 等 ${changes.length} 项` : ""}。`
    : "今日无排名变化。";
  const top = board.entries.slice(0, 10).map(e => `${e.rank}. ${e.name}`).join("\n");
  return `    <item>
      <title>${escapeXml(`${board.title}（${dateLabel}）`)}</title>
      <guid isPermaLink="false">rankings-${board.key}-${board.capturedAt.slice(0, 10)}</guid>
      <pubDate>${escapeDate(board.capturedAt)}</pubDate>
      <description>${escapeXml(`今日前 10：\n${top}\n${changeSummary}`)}</description>
    </item>`;
}

/** 生成榜单 RSS XML；还没有成功快照时返回 null（调用方回 404）。 */
export async function rankingsFeedXml(): Promise<string | null> {
  const data = await loadRankingsPage();
  if (!data) return null;
  const siteUrl = config.siteUrl.replace(/\/$/, "");
  const items = data.boards.map(boardItem).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>AIGameHot 游戏平台榜单</title>
    <link>${escapeXml(siteUrl + "/rankings")}</link>
    <description>H5 游戏平台（Playgama 等）的榜单每日快照与排名变化</description>
    <language>zh-CN</language>
    <atom:link href="${escapeXml(siteUrl + "/feed/rankings.xml")}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;
}

/** 采集记录的分页读取（RSS 之外，供诊断用的轻量查询）。 */
export async function lastCaptureLog(limit = 10) {
  return sql`SELECT b.platform, b.board_key, s.capture_date, s.status, s.game_count, s.error
    FROM ranking_snapshots s JOIN ranking_boards b ON b.id = s.board_id
    ORDER BY s.created_at DESC LIMIT ${limit}`;
}
