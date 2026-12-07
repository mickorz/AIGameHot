// 玩法趋势聚合（Batch 3C + 4.1 加固）：完全程序化，无 AI。按「一级品类 × 机制组合」聚合
// 独立游戏（game_entity 去重），识别正在升温的玩法组合。
// Batch 4.1 修复：
//   - 增长判定用真实市场动能（market 子分 momentum，从排名历史回归计算）——不再用市场总分代理
//   - platformCount 用组合内全部游戏的平台并集——不再取单游戏最大值
//   - cross_platform 加严：≥3 有效 + ≥2 增长 + 增长游戏实际分布在 ≥2 平台
//   - heat7d/heat30d 用评分历史聚合（数据不足返回 null，诚实标记）
import { sql } from "@aihot/backend/db";
import { loadMarketInputs, marketScore } from "../scoring/market.ts";

export const TREND_ALGORITHM_VERSION = 2;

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

/** 聚合输入行（4.1：platforms 为平台并集计算来源）。 */
export interface AggInput {
  gameId: number;
  genreKey: string | null;
  mechanics: string[];
  /** 该游戏出现的平台（platform_games.platform）。 */
  platforms: string[];
  marketScore: number | null;
  /** 真实市场动能（market 子分 momentum，50 为持平）。 */
  momentum: number | null;
}

/** 聚合与状态判定（纯函数，可测可复现）。 */
export function aggregateTrends(games: readonly AggInput[]): TrendRow[] {
  // 按 (genre, 排序后的机制组合) 分组，game_entity 天然去重（每个实体一行输入）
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
    // 增长 = 真实动能 > 50（回归斜率为正），不是市场总分高
    const growing = marketValid.filter(g => (g.momentum ?? 0) > 50);
    // 平台覆盖 = 组合内全部游戏的平台并集
    const platforms = new Set(list.flatMap(g => g.platforms));
    // 增长游戏的实际平台分布（cross_platform 判定用）
    const growingPlatforms = new Set(growing.flatMap(g => g.platforms));
    let status: TrendRow["trendStatus"] = "insufficient_data";
    if (marketValid.length >= 3) {
      status = "trend_candidate";
      if (growing.length >= 2) {
        status = "emerging";
        if (growingPlatforms.size >= 2) status = "cross_platform";
      }
    }
    rows.push({
      genreKey, mechanicsKey,
      gameCount: list.length,
      marketValidGameCount: marketValid.length,
      growingGameCount: growing.length,
      platformCount: platforms.size,
      heat7d: null, heat30d: null, // 由 computeTrends 从评分历史填充
      trendStatus: status,
      sampleGameIds: list.map(g => g.gameId),
    });
  }
  return rows.sort((a, b) => b.marketValidGameCount - a.marketValidGameCount || b.gameCount - a.gameCount);
}

/** 7/30 日热度：组合内游戏的评分快照历史聚合（平均 watch_score）；历史不足返回 null。 */
async function heatFor(sampleGameIds: number[], days: number): Promise<number | null> {
  const rows = await sql<{ watch_score: number | null }[]>`
    SELECT watch_score FROM game_watch_scores
    WHERE game_id IN ${sql(sampleGameIds)} AND algorithm_version = 1
      AND computed_at > now() - make_interval(days => ${days})`;
  const valid = rows.map(r => r.watch_score).filter((s): s is number => s !== null);
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
}

/** 每日趋势入口：读画像（归一化）+ 评分 + 真实动能，聚合写快照（同日幂等）。 */
export async function computeTrends(): Promise<{ rows: number; emerging: number; candidates: number }> {
  const games = await sql<{ game_id: number; genre_key: string | null; mechanics: string[]; platforms: string[]; market_score: number | null }[]>`
    SELECT DISTINCT ON (a.game_id) a.game_id,
      (a.profile->'normalized'->>'genrePrimary') AS genre_key,
      coalesce((SELECT array_agg(m) FROM jsonb_array_elements_text(a.profile->'normalized'->'mechanics') m), '{}') AS mechanics,
      coalesce((SELECT array_agg(DISTINCT pg.platform) FROM game_entity_platforms gep JOIN platform_games pg ON pg.id = gep.platform_game_id WHERE gep.game_id = a.game_id), '{}') AS platforms,
      s.market_score
    FROM game_watch_assessments a
    LEFT JOIN LATERAL (
      SELECT market_score FROM game_watch_scores
      WHERE game_id = a.game_id AND algorithm_version = 1 ORDER BY computed_at DESC LIMIT 1
    ) s ON true
    WHERE a.prompt_version = '1'
    -- 4.1 补丁：每实体只取最新画像（证据变化产生多版本 assessments，
    -- 不去重会重复计数、虚构增长游戏数、虚假达到 3 款趋势门槛）
    ORDER BY a.game_id, a.created_at DESC, a.id DESC`;
  // 真实动能：逐游戏从排名历史回归计算（market 子分 momentum）
  const aggInput: AggInput[] = [];
  for (const g of games) {
    const inputs = await loadMarketInputs(g.game_id);
    const market = marketScore(inputs);
    aggInput.push({
      gameId: g.game_id, genreKey: g.genre_key, mechanics: g.mechanics ?? [],
      platforms: g.platforms ?? [], marketScore: g.market_score,
      momentum: market.valid ? market.sub.momentum : null,
    });
  }
  const rows = aggregateTrends(aggInput);
  await sql`DELETE FROM genre_trend_snapshots WHERE computed_at::date = current_date AND algorithm_version = ${TREND_ALGORITHM_VERSION}`;
  for (const r of rows) {
    r.heat7d = await heatFor(r.sampleGameIds, 7);
    r.heat30d = await heatFor(r.sampleGameIds, 30);
    await sql`INSERT INTO genre_trend_snapshots (genre_key, mechanics_key, game_count, market_valid_game_count, growing_game_count, platform_count, heat_7d, heat_30d, trend_status, sample_game_ids, algorithm_version)
      VALUES (${r.genreKey}, ${r.mechanicsKey}, ${r.gameCount}, ${r.marketValidGameCount}, ${r.growingGameCount}, ${r.platformCount}, ${r.heat7d}, ${r.heat30d}, ${r.trendStatus}, ${sql.json(r.sampleGameIds as never)}, ${TREND_ALGORITHM_VERSION})`;
  }
  return { rows: rows.length, emerging: rows.filter(r => r.trendStatus === "emerging" || r.trendStatus === "cross_platform").length, candidates: rows.filter(r => r.trendStatus === "trend_candidate").length };
}
