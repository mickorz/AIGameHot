// 新闻事件评分（产品方案 §二.3）：确定性规则，证据独立性复用 story_signals。
// 只统计 confidence ≥ 0.8 的关联（候选级 0.5 待人工确认，不产生评分证据）。
import { sql } from "@aihot/backend/db";

export interface NewsLinkInput {
  eventType: string;
  verified: boolean;
  /** 最近一次事实距今天数。 */
  daysAgo: number;
  /** 该事件的独立来源参与者数（participant_key distinct）。 */
  independentSources: number;
}

export interface NewsResult {
  /** 0-100；valid=false 表示无有效证据。 */
  score: number;
  valid: boolean;
  sub: { sources: number; freshness: number; verified: number; typeBonus: number };
}

const HIGH_VALUE_TYPES = new Set(["breakout_case", "game_launch", "gameplay_innovation"]);
const MID_VALUE_TYPES = new Set(["platform_distribution", "monetization"]);

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/** 新闻事件：四子指标加权（0.35 来源 / 0.25 新鲜 / 0.25 已验证 / 0.15 类型）。 */
export function newsScore(links: readonly NewsLinkInput[]): NewsResult {
  const valid = links.filter(l => l.independentSources >= 0);
  if (valid.length === 0) {
    return { score: 0, valid: false, sub: { sources: 0, freshness: 0, verified: 0, typeBonus: 0 } };
  }
  // 独立来源：多事件取最大（同一事件的转载已被 participant 折叠）
  const maxSources = Math.max(...valid.map(l => l.independentSources));
  const sources = maxSources >= 3 ? 100 : maxSources === 2 ? 70 : 40;
  const daysAgo = Math.min(...valid.map(l => l.daysAgo));
  const freshness = daysAgo <= 3 ? 100 : daysAgo <= 7 ? 70 : daysAgo <= 14 ? 40 : daysAgo <= 30 ? 20 : 10;
  const verifiedRatio = valid.filter(l => l.verified).length / valid.length;
  const verified = clamp(verifiedRatio * 100);
  const typeBonus = valid.some(l => HIGH_VALUE_TYPES.has(l.eventType)) ? 100 : valid.some(l => MID_VALUE_TYPES.has(l.eventType)) ? 70 : 40;
  const score = clamp(0.35 * sources + 0.25 * freshness + 0.25 * verified + 0.15 * typeBonus);
  return { score, valid: true, sub: { sources, freshness, verified, typeBonus } };
}

/** 装配新闻证据输入：该实体的有效关联 + 每事件的独立来源数与最近事实时间。 */
export async function loadNewsInputs(gameId: number): Promise<NewsLinkInput[]> {
  return sql<NewsLinkInput[]>`
    SELECT l.event_type AS "eventType", l.verified,
           greatest(0, floor(extract(epoch from now() - f.created_at) / 86400))::int AS "daysAgo",
           coalesce((SELECT count(DISTINCT ss.participant_key) FROM story_signals ss
                     WHERE ss.story_id = l.story_id), 0)::int AS "independentSources"
    FROM game_watch_news_links l
    JOIN facts f ON f.id = l.fact_id
    WHERE l.game_id = ${gameId} AND l.confidence >= 0.8`;
}
