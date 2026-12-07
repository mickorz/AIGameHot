// 综合关注指数与评分快照（Batch 2 汇总层）。
// 核心契约（产品方案 §三）：未知维度不按 0 分——watch_score 是有效维度的加权平均，
// coverage 是有效权重占比；两者分开发布，暂定分不冒充完整评分。
// research/developer 维度 Batch 3 才有值，此处恒 null（不参与计算）。
import { sql } from "@aihot/backend/db";
import { loadMarketInputs, marketScore } from "./market.ts";
import { loadNewsInputs, newsScore } from "./news.ts";

export const ALGORITHM_VERSION = 1;
export const WEIGHTS = { market: 30, news: 20, research: 35, developer: 15 } as const;

export interface WatchScoreResult {
  marketScore: number | null;
  newsScore: number | null;
  researchScore: number | null;
  developerValueScore: number | null;
  /** 0-100：有效维度的加权平均。 */
  watchScore: number | null;
  /** 0-1：有效权重占比。 */
  coverage: number;
  evidenceCount: number;
}

/** 综合分：缺失维度剔除重归一；无任何有效维度返回 null。 */
export function computeWatchScore(
  market: number | null,
  news: number | null,
  research: number | null = null,
  developer: number | null = null,
  evidenceCount = 0,
): WatchScoreResult {
  const dims: Array<[keyof typeof WEIGHTS, number | null]> = [["market", market], ["news", news], ["research", research], ["developer", developer]];
  const valid = dims.filter(([, s]) => s !== null) as Array<[keyof typeof WEIGHTS, number]>;
  if (valid.length === 0) {
    return { marketScore: market, newsScore: news, researchScore: research, developerValueScore: developer, watchScore: null, coverage: 0, evidenceCount };
  }
  const weightSum = valid.reduce((a, [k]) => a + WEIGHTS[k], 0);
  const watch = valid.reduce((a, [k, s]) => a + WEIGHTS[k] * s, 0) / weightSum;
  return {
    marketScore: market, newsScore: news, researchScore: research, developerValueScore: developer,
    watchScore: Math.round(watch * 10) / 10,
    coverage: weightSum / 100,
    evidenceCount,
  };
}

export interface ScoringSummary {
  /** 计算了多少个游戏。 */
  games: number;
  /** market/news 有效的数量。 */
  marketValid: number;
  newsValid: number;
  /** coverage ≥ 50% 且 ≥2 维度有效（产品方案的关注门槛，状态机落地在 Batch 4）。 */
  watchworthy: number;
  date: string;
}

/** 每日评分（cron 08:00）：候选池全部条目重算，写快照（同日同版本幂等重写）。 */
export async function computeAllScores(): Promise<ScoringSummary> {
  const items = await sql<{ game_id: number }[]>`
    SELECT game_id FROM game_watch_items ORDER BY game_id`;
  let marketValid = 0;
  let newsValid = 0;
  let watchworthy = 0;

  for (const { game_id: gameId } of items) {
    const market = await loadMarketInputs(gameId);
    const marketResult = marketScore(market);
    if (marketResult.valid) marketValid += 1;
    const newsInputs = await loadNewsInputs(gameId);
    const newsResult = newsScore(newsInputs);
    if (newsResult.valid) newsValid += 1;
    // research/developer 维度（Batch 3）：读最新画像评分
    const [assessment] = await sql<{ research_score: number | null; developer_value_score: number | null }[]>`
      SELECT research_score, developer_value_score FROM game_watch_assessments
      WHERE game_id = ${gameId} ORDER BY created_at DESC LIMIT 1`;

    const result = computeWatchScore(
      marketResult.valid ? marketResult.score : null,
      newsResult.valid ? newsResult.score : null,
      assessment?.research_score ?? null,
      assessment?.developer_value_score ?? null,
      newsInputs.length,
    );
    const evidenceCount = newsInputs.length + (marketResult.valid ? 1 : 0);
    if (result.watchScore !== null && (result.coverage >= 0.5) && ((marketResult.valid ? 1 : 0) + (newsResult.valid ? 1 : 0) >= 2)) watchworthy += 1;

    // 同日同版本幂等：先删当日旧行
    await sql`DELETE FROM game_watch_scores WHERE game_id = ${gameId} AND algorithm_version = ${ALGORITHM_VERSION} AND computed_at::date = current_date`;
    await sql`INSERT INTO game_watch_scores (game_id, market_score, news_score, research_score, developer_value_score, watch_score, coverage, evidence_count, confidence, algorithm_version)
      VALUES (${gameId}, ${marketResult.valid ? marketResult.score : null}, ${newsResult.valid ? newsResult.score : null}, ${assessment?.research_score ?? null}, ${assessment?.developer_value_score ?? null},
              ${result.watchScore}, ${result.coverage}, ${evidenceCount}, 0, ${ALGORITHM_VERSION})`;
  }
  return { games: items.length, marketValid, newsValid, watchworthy, date: new Date().toISOString().slice(0, 10) };
}
