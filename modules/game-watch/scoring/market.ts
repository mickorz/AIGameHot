// 市场表现评分（产品方案 §二.1）：程序计算，无 AI。
// 技术要点：相对排名百分位（跨榜单可比）、增长看斜率（非单次涨幅，X 轴用真实日期差）、
// 持续性 = 在榜天数 / 可用快照天数（失败日不计分母）、缺失不按 0。
import { sql } from "@aihot/backend/db";

/** 相对排名百分位：P = 100×(N−r)/(N−1)。榜单长度 ≤1 时第 1 名满分，其余无效。 */
export function relativePercentile(rank: number, boardSize: number): number | null {
  if (boardSize <= 1) return rank === 1 ? 100 : null;
  if (rank < 1 || rank > boardSize) return null;
  return (100 * (boardSize - rank)) / (boardSize - 1);
}

/** 线性回归斜率：输入 [x, y] 点对（x 是真实天数差——不连续日期不当连续序号），y 是百分位。 */
export function slope(points: ReadonlyArray<readonly [number, number]>): number {
  const n = points.length;
  if (n < 2) return 0;
  const mx = points.reduce((a, [x]) => a + x, 0) / n;
  const my = points.reduce((a, [, y]) => a + y, 0) / n;
  let num = 0;
  let den = 0;
  for (const [x, y] of points) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

export interface MarketInputs {
  /** 最近 ≤8 个有效日的「当日最佳百分位」（时间正序，带真实日期）。 */
  dailyBest: ReadonlyArray<{ date: string; percentile: number }>;
  /** 可用快照天数：该游戏所在榜单成功采集的日期数（失败日不计）。 */
  snapshotDays: number;
  /** 在榜天数：游戏实际出现在成功快照中的日期数。 */
  onBoardDays: number;
  /** 出现过的不同榜单数（按榜单 id 计）。 */
  boardCount: number;
  /** 实体首次发现距今天数。 */
  daysSinceFirstSeen: number;
  /** 同平台游玩次数百分位（缺失 null，子指标剔除不扣分）。 */
  playPercentile: number | null;
}

export interface MarketResult {
  /** 0-100；valid=false 表示维度无效（数据不足，不参与综合）。 */
  score: number;
  valid: boolean;
  sub: { momentum: number; persistence: number; multiBoard: number; newness: number; play: number | null };
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/** 真实日期 → 天数序号（回归的 X 轴）。 */
const dayIndex = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** 市场表现：五子指标加权（缺失子指标剔除重归一）。 */
export function marketScore(inputs: MarketInputs): MarketResult {
  if (inputs.dailyBest.length < 2) {
    return { score: 0, valid: false, sub: { momentum: 0, persistence: 0, multiBoard: 0, newness: 0, play: null } };
  }
  const points = inputs.dailyBest.map(p => [dayIndex(p.date), p.percentile] as const);
  const slope7 = slope(points);
  const slope3 = slope(points.slice(-3));
  const momentum = clamp(50 + (0.6 * slope7 + 0.4 * slope3) * 8);
  // 持续性：在榜天数 / 可用快照天数（失败采集日不算分母——快照状态机约束）
  const persistence = clamp(inputs.snapshotDays > 0 ? (inputs.onBoardDays / inputs.snapshotDays) * 100 : 0);
  const multiBoard = inputs.boardCount >= 3 ? 100 : inputs.boardCount === 2 ? 70 : inputs.boardCount === 1 ? 40 : 0;
  const newness = inputs.daysSinceFirstSeen <= 3 ? 100 : inputs.daysSinceFirstSeen <= 7 ? 70 : inputs.daysSinceFirstSeen <= 14 ? 40 : 10;
  const play = inputs.playPercentile === null ? null : clamp(inputs.playPercentile);

  // 子级加权（0.40/0.25/0.20/0.10/0.05），缺失子指标重归一
  const parts: Array<[number, number]> = [[momentum, 0.40], [persistence, 0.25], [multiBoard, 0.20], [newness, 0.10]];
  if (play !== null) parts.push([play, 0.05]);
  const weightSum = parts.reduce((a, [, w]) => a + w, 0);
  return { score: clamp(parts.reduce((a, [s, w]) => a + s * w, 0) / weightSum), valid: true, sub: { momentum, persistence, multiBoard, newness, play } };
}

/**
 * 装配市场输入。持续性的两个口径分开统计（Batch 2.1 修复：此前两变量语义颠倒）：
 * available = 该游戏出现过的榜单成功采集的日期（DISTINCT，同日多榜只算一天）；
 * onboard = 游戏实际出现在成功快照中的日期。
 */
export async function loadMarketInputs(gameId: number): Promise<MarketInputs> {
  const days = await sql<{ date: string; percentile: number }[]>`
    SELECT s.capture_date::text AS date, max(100.0 * (s.game_count - e.rank) / greatest(s.game_count - 1, 1)) AS percentile
    FROM ranking_entries e
    JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
    JOIN game_entity_platforms gep ON gep.platform_game_id = e.game_id
    WHERE gep.game_id = ${gameId} AND s.capture_date > current_date - 8
    GROUP BY s.capture_date ORDER BY s.capture_date`;
  const [meta] = await sql<{ board_count: number; first_seen: Date | null; snapshot_days: number; on_board_days: number }[]>`
    WITH boards AS (
      SELECT DISTINCT s.board_id FROM ranking_entries e
      JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
      JOIN game_entity_platforms gep ON gep.platform_game_id = e.game_id
      WHERE gep.game_id = ${gameId}
    ),
    available AS (
      SELECT DISTINCT sd.capture_date FROM ranking_snapshots sd
      JOIN boards ON boards.board_id = sd.board_id
      WHERE sd.status = 'success' AND sd.capture_date > current_date - 8
    ),
    onboard AS (
      SELECT DISTINCT s.capture_date FROM ranking_entries e
      JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success' AND s.capture_date > current_date - 8
      JOIN game_entity_platforms gep ON gep.platform_game_id = e.game_id
      WHERE gep.game_id = ${gameId}
    )
    SELECT (SELECT count(DISTINCT sd.board_id) FROM ranking_snapshots sd JOIN boards ON boards.board_id = sd.board_id) AS board_count,
      (SELECT min(first_seen_at) FROM game_entities WHERE id = ${gameId}) AS first_seen,
      (SELECT count(*) FROM available) AS snapshot_days,
      (SELECT count(*) FROM onboard) AS on_board_days`;
  const daysSinceFirstSeen = meta?.first_seen ? Math.floor((Date.now() - new Date(meta.first_seen).getTime()) / 86_400_000) : 999;
  return {
    dailyBest: days.map(d => ({ date: d.date, percentile: Math.max(0, Math.min(100, Number(d.percentile))) })),
    snapshotDays: Number(meta?.snapshot_days ?? 0),
    onBoardDays: Number(meta?.on_board_days ?? 0),
    boardCount: Number(meta?.board_count ?? 0),
    daysSinceFirstSeen,
    playPercentile: null, // 同平台游玩量百分位待真实 playCount 数据积累后装配（缺失不扣分）
  };
}
