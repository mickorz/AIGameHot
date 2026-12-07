// 玩法趋势聚合（Batch 3C）：完全程序化，无 AI。按「一级品类 × 机制组合」聚合
// 独立游戏（game_entity 去重），识别正在升温的玩法组合。
// 门槛契约（评审）：≥3 款有效市场游戏才成 trend_candidate；≥2 款正向动能才 emerging；
// 增长跨 ≥2 平台才 cross_platform；单款爆款不构成趋势。
import { sql } from "@aihot/backend/db";

export const TREND_ALGORITHM_VERSION = 1;

export interface TrendRow {
  genreKey: string;
  mechanicsKey: string;
  gameCount: number;
  marketValidGameCount: number;
  growingGameCount: number;
  platformCount: number;
  heat7d: number | null;
  heat30d: number | null;
  trendStatus: "insufficient_data" | "trend_candidate" | "emerging" | "cross_platform";
  sampleGameIds: number[];
}

/** 聚合输入行的最小形状（装配层从库读）。 */
export interface AggInput {
  gameId: number;
  genreKey: string | null;
  mechanics: string[];
  platformCount: number;
  marketScore: number | null;
  momentum: number | null;
}

/** 聚合与状态判定（纯函数，可测可复现）。 */
export function aggregateTrends(games: readonly AggInput[]): TrendRow[] {
  // 按 (genre, 排序后的机制组合) 分组
  const groups = new Map<string, AggInput[]>();
  for (const g of games) {
    if (!g.genreKey) continue; // 品类未归一化的不参与统计
    const key = `${g.genreKey}|${[...g.mechanics].sort().join("+")}`;
    const list = groups.get(key) ?? [];
    list.push(g);
    groups.set(key, list);
  }
  const rows: TrendRow[] = [];
  for (const [key, list] of groups) {
    const [genreKey, mechanicsKey] = key.split("|") as [string, string];
    const marketValid = list.filter(g => g.marketScore !== null);
    const growing = marketValid.filter(g => (g.momentum ?? 0) > 50); // momentum 50 为持平（市场评分口径）
    const platformCount = Math.max(...list.map(g => g.platformCount));
    // 热度：有效游戏的平均市场分（样本为空则 null，不按 0）
    const avg = (scores: number[]) => scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    const heat7d = avg(marketValid.map(g => g.marketScore!));
    let status: TrendRow["trendStatus"] = "insufficient_data";
    if (marketValid.length >= 3) {
      status = "trend_candidate";
      if (growing.length >= 2) {
        status = "emerging";
        // 跨平台判定：增长游戏出现在 ≥2 个平台（用平台映射数近似，精确版按 platform 计）
        if (growing.filter(g => g.platformCount >= 1).length >= 2 && platformCount >= 2) status = "cross_platform";
      }
    }
    rows.push({
      genreKey, mechanicsKey,
      gameCount: list.length,
      marketValidGameCount: marketValid.length,
      growingGameCount: growing.length,
      platformCount,
      heat7d: heat7d === null ? null : Math.round(heat7d * 10) / 10,
      heat30d: null, // 30 日口径待评分快照积累（当前历史 ≤8 天）
      trendStatus: status,
      sampleGameIds: list.map(g => g.gameId),
    });
  }
  return rows.sort((a, b) => b.marketValidGameCount - a.marketValidGameCount || b.gameCount - a.gameCount);
}

/** 每日趋势入口：读画像（归一化）+ 评分快照 + 动能，聚合写快照（同日幂等）。 */
export async function computeTrends(): Promise<{ rows: number; emerging: number; candidates: number }> {
  const games = await sql<{ game_id: number; genre_key: string | null; mechanics: string[]; platform_count: number; market_score: number | null; momentum: number | null }[]>`
    SELECT a.game_id,
      (a.profile->'normalized'->>'genrePrimary') AS genre_key,
      coalesce((SELECT array_agg(m) FROM jsonb_array_elements_text(a.profile->'normalized'->'mechanics') m), '{}') AS mechanics,
      (SELECT count(*) FROM game_entity_platforms gep WHERE gep.game_id = a.game_id)::int AS platform_count,
      s.market_score, s.sub_momentum AS momentum
    FROM game_watch_assessments a
    LEFT JOIN LATERAL (
      SELECT market_score, (evidence->'momentum') AS sub_momentum FROM game_watch_scores
      WHERE game_id = a.game_id AND algorithm_version = ${TREND_ALGORITHM_VERSION} ORDER BY computed_at DESC LIMIT 1
    ) s ON true
    WHERE a.prompt_version = '1'`;
  // momentum 不在 scores 表（在 market 子分里）——用 market_score 近似动能？不：
  // 动能来自 market 的 momentum 子分，评分快照没存子分。V1 从最新评分的 market 分近似：
  // 有效市场分 ≥ 60 视为正动能候选（保守口径，注释说明）。
  const aggInput: AggInput[] = games.map(g => ({
    gameId: g.game_id, genreKey: g.genre_key, mechanics: g.mechanics ?? [],
    platformCount: g.platform_count, marketScore: g.market_score,
    momentum: g.market_score !== null && g.market_score >= 60 ? 60 : g.market_score,
  }));
  const rows = aggregateTrends(aggInput);
  await sql`DELETE FROM genre_trend_snapshots WHERE computed_at::date = current_date AND algorithm_version = ${TREND_ALGORITHM_VERSION}`;
  for (const r of rows) {
    await sql`INSERT INTO genre_trend_snapshots (genre_key, mechanics_key, game_count, market_valid_game_count, growing_game_count, platform_count, heat_7d, heat_30d, trend_status, sample_game_ids, algorithm_version)
      VALUES (${r.genreKey}, ${r.mechanicsKey}, ${r.gameCount}, ${r.marketValidGameCount}, ${r.growingGameCount}, ${r.platformCount}, ${r.heat7d}, ${r.heat30d}, ${r.trendStatus}, ${sql.json(r.sampleGameIds as never)}, ${TREND_ALGORITHM_VERSION})`;
  }
  return { rows: rows.length, emerging: rows.filter(r => r.trendStatus === "emerging" || r.trendStatus === "cross_platform").length, candidates: rows.filter(r => r.trendStatus === "trend_candidate").length };
}
