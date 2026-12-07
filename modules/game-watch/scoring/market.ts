// 市场表现评分（产品方案 §二.1）：程序计算，无 AI。
// 技术要点：相对排名百分位（跨榜单可比）、增长看斜率（非单次涨幅）、缺失不按 0。
import { sql } from "@aihot/backend/db";

/** 相对排名百分位：P = 100×(N−r)/(N−1)。榜单长度 ≤1 时第 1 名满分，其余无效。 */
export function relativePercentile(rank: number, boardSize: number): number | null {
  if (boardSize <= 1) return rank === 1 ? 100 : null;
  if (rank < 1 || rank > boardSize) return null;
  return (100 * (boardSize - rank)) / (boardSize - 1);
}

/** 线性回归斜率：每日百分位随时间的平均变化（每天百分位点）。 */
export function slope(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  const my = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - mx) * (values[i]! - my);
    den += (i - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

export interface MarketInputs {
  /** 最近 ≤7 个有效日的「当日最佳百分位」（时间正序）。 */
  dailyBest: readonly number[];
  /** 有成功快照的天数（持续性的分母：失败日不计入）。 */
  snapshotDays: number;
  /** 在榜天数。 */
  onBoardDays: number;
  /** 出现过的不同榜单数。 */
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

/** 市场表现：五子指标加权（缺失子指标剔除重归一）。 */
export function marketScore(inputs: MarketInputs): MarketResult {
  if (inputs.dailyBest.length < 2) {
    return { score: 0, valid: false, sub: { momentum: 0, persistence: 0, multiBoard: 0, newness: 0, play: null } };
  }
  const week = inputs.dailyBest;
  const slope7 = slope(week);
  const slope3 = slope(week.slice(-3));
  const momentum = clamp(50 + (0.6 * slope7 + 0.4 * slope3) * 8);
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

/** 装配市场输入：某实体最近 7 个成功快照日的排名（跨其全部平台映射）。 */
export async function loadMarketInputs(gameId: number): Promise<MarketInputs> {
  const days = await sql<{ date: string; percentile: number }[]>`
    SELECT s.capture_date::text AS date, max(100.0 * (s.game_count - e.rank) / greatest(s.game_count - 1, 1)) AS percentile
    FROM ranking_entries e
    JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
    JOIN game_entity_platforms gep ON gep.platform_game_id = e.game_id
    WHERE gep.game_id = ${gameId} AND s.capture_date > current_date - 8
    GROUP BY s.capture_date ORDER BY s.capture_date`;
  const [meta] = await sql<{ board_count: number; first_seen: Date | null; snapshot_days: number; on_board_days: number }[]>`
    SELECT count(DISTINCT b.board_key) AS board_count,
      (SELECT min(ge.first_seen_at) FROM game_entities ge WHERE ge.id = ${gameId}) AS first_seen,
      count(DISTINCT s.capture_date) AS snapshot_days,
      count(DISTINCT sd.capture_date) AS on_board_days
    FROM ranking_entries e
    JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success' AND s.capture_date > current_date - 8
    LEFT JOIN ranking_snapshots sd ON sd.board_id = s.board_id AND sd.status = 'success' AND sd.capture_date > current_date - 8
    JOIN game_entity_platforms gep ON gep.platform_game_id = e.game_id
    JOIN ranking_boards b ON b.id = s.board_id
    WHERE gep.game_id = ${gameId}`;
  const daysSinceFirstSeen = meta?.first_seen ? Math.floor((Date.now() - new Date(meta.first_seen).getTime()) / 86_400_000) : 999;
  return {
    dailyBest: days.map(d => Math.max(0, Math.min(100, Number(d.percentile)))),
    snapshotDays: Number(meta?.snapshot_days ?? 0),
    onBoardDays: Number(meta?.on_board_days ?? 0),
    boardCount: Number(meta?.board_count ?? 0),
    daysSinceFirstSeen,
    playPercentile: null, // 同平台游玩量百分位待真实 playCount 数据积累后装配（缺失不扣分）
  };
}
