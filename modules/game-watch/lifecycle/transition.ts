// 关注生命周期状态机（Batch 4A）：确定性转换 + 人工覆盖。
// 转换规则（产品方案 §五，V1 保守口径）：
//   candidate → watching   coverage ≥ 0.5 且 ≥2 个有效维度（与评分门槛一致）
//   watching → featured    watch ≥ 75、coverage ≥ 0.65、研究分已完成（产品方案重点关注门槛）
//   featured → cooling     最近 3 个评分快照的 watch 全 < 50（升级降级阈值分离，防门槛抖动）
//   cooling → archived     30 天无新证据且最新 watch < 35
//   任意 → watching        当日出现新强信号（新上榜 / 新游戏新闻证据）
// 人工覆盖（manual_override）：pinned 永远展示且不被降级、ignored 不展示不转状态、note 研究笔记。
import { sql } from "@aihot/backend/db";

export interface LifecycleSummary {
  transitions: Array<{ gameId: number; from: string; to: string; reason: string }>;
  items: number;
}

/** 纯函数：单条目的目标状态（人工忽略冻结状态机）。 */
export function targetStatus(current: string, latest: { watchScore: number | null; coverage: number; validDimensions: number; researchDone: boolean; recentWatchScores: number[]; daysSinceEvidence: number; hasSignalToday: boolean }): { status: string; reason: string } | null {
  if (current === "archived") {
    // 归档可被强信号重新唤醒（产品方案：任意状态 → Watching）；否则终态
    if (latest.hasSignalToday) return { status: "watching", reason: "归档后重新出现强信号" };
    return null;
  }
  if (latest.hasSignalToday && current !== "watching" && current !== "featured") return { status: "watching", reason: "当日新信号" };
  if (current === "candidate") {
    if (latest.coverage >= 0.5 && latest.validDimensions >= 2) return { status: "watching", reason: "两类有效信号" };
    return null;
  }
  if (current === "watching") {
    if (latest.watchScore !== null && latest.watchScore >= 75 && latest.coverage >= 0.65 && latest.researchDone) {
      return { status: "featured", reason: "达到重点关注门槛" };
    }
    return null;
  }
  if (current === "featured") {
    if (latest.recentWatchScores.length >= 3 && latest.recentWatchScores.every(s => s < 50)) {
      return { status: "cooling", reason: "连续3次评分低于50" };
    }
    return null;
  }
  if (current === "cooling") {
    if (latest.daysSinceEvidence >= 30 && (latest.watchScore ?? 0) < 35) {
      return { status: "archived", reason: "30天无新证据且低分" };
    }
    if (latest.hasSignalToday) return { status: "watching", reason: "重新出现强信号" };
    return null;
  }
  return null;
}

/** 每日生命周期应用（cron 10:00）：按评分快照与信号驱动状态，人工覆盖优先。 */
export async function applyLifecycle(): Promise<LifecycleSummary> {
  const items = await sql<{ game_id: number; status: string; manual_override: { pinned?: boolean; ignored?: boolean } | null }[]>`
    SELECT game_id, status, manual_override FROM game_watch_items ORDER BY game_id`;
  const transitions: LifecycleSummary["transitions"] = [];

  for (const item of items) {
    if (item.manual_override?.ignored) continue; // 人工忽略：冻结
    const [latest] = await sql<{ watch_score: number | null; coverage: number; market_score: number | null; news_score: number | null; research_score: number | null }[]>`
      SELECT watch_score, coverage, market_score, news_score, research_score FROM game_watch_scores
      WHERE game_id = ${item.game_id} AND algorithm_version = 1 ORDER BY computed_at DESC LIMIT 1`;
    if (!latest) continue;
    const validDimensions = [latest.market_score, latest.news_score, latest.research_score].filter(s => s !== null).length;
    const recent = await sql<{ watch_score: number | null }[]>`
      SELECT watch_score FROM game_watch_scores WHERE game_id = ${item.game_id} AND algorithm_version = 1
      ORDER BY computed_at DESC LIMIT 3`;
    // 强信号 = 当日（北京时间口径用日期边界）的新上榜或上升（跌出 out 不提升关注等级）
    const [signal] = await sql<{ has_today: boolean; last_signal: string | null }[]>`
      SELECT (
        EXISTS (SELECT 1 FROM ranking_changes rc
                WHERE rc.game_id IN (SELECT platform_game_id FROM game_entity_platforms WHERE game_id = ${item.game_id})
                  AND rc.capture_date = current_date AND rc.change_type IN ('new', 'up'))
        OR EXISTS (SELECT 1 FROM game_watch_news_links l
                   WHERE l.game_id = ${item.game_id} AND l.created_at::date = current_date)
      ) AS has_today,
      greatest(
        (SELECT max(rc.created_at)::text FROM ranking_changes rc WHERE rc.game_id IN (SELECT platform_game_id FROM game_entity_platforms WHERE game_id = ${item.game_id}) AND rc.change_type IN ('new', 'up')),
        (SELECT max(l.created_at)::text FROM game_watch_news_links l WHERE l.game_id = ${item.game_id})
      ) AS last_signal`;
    const daysSinceEvidence = signal?.last_signal ? Math.floor((Date.now() - new Date(signal.last_signal).getTime()) / 86_400_000) : 999;
    const hasSignalToday = signal?.has_today === true;

    const pinned = item.manual_override?.pinned === true;
    const to = targetStatus(item.status, {
      watchScore: latest.watch_score, coverage: Number(latest.coverage), validDimensions,
      researchDone: latest.research_score !== null,
      recentWatchScores: recent.map(r => r.watch_score ?? 0),
      daysSinceEvidence, hasSignalToday,
    });
    if (to && to.status !== item.status && !(pinned && to.status !== "featured")) {
      await sql`UPDATE game_watch_items SET status = ${to.status}, updated_at = now() WHERE game_id = ${item.game_id}`;
      transitions.push({ gameId: item.game_id, from: item.status, to: to.status, reason: to.reason });
    }
  }
  return { transitions, items: items.length };
}
