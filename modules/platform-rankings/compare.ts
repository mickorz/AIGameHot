// 变化计算：纯函数，输入两份有序排名（带已入库的 game_id），输出变化行。
// 上一条成功快照里不存在的 → new；存在的比大小 → up/down；当前快照里没有的 → out。
// streakDays 由调用方查历史快照算好传入（连续成功快照里连续出现的天数）。
import type { RankChange, RankedGame } from "./types.ts";

export const ALGORITHM_VERSION = 1;

export function computeChanges(
  previous: readonly RankedGame[],
  current: readonly RankedGame[],
  streaks: ReadonlyMap<number, number> = new Map(),
): RankChange[] {
  const prevByGame = new Map(previous.map(g => [g.gameId, g.rank] as const));
  const curByGame = new Map(current.map(g => [g.gameId, g.rank] as const));
  const changes: RankChange[] = [];

  for (const { gameId, rank } of current) {
    const before = prevByGame.get(gameId);
    if (before === undefined) {
      changes.push({ gameId, previousRank: null, currentRank: rank, changeType: "new", changeAmount: rank, streakDays: streaks.get(gameId) ?? 1 });
    } else if (before > rank) {
      changes.push({ gameId, previousRank: before, currentRank: rank, changeType: "up", changeAmount: before - rank, streakDays: streaks.get(gameId) ?? null });
    } else if (before < rank) {
      changes.push({ gameId, previousRank: before, currentRank: rank, changeType: "down", changeAmount: rank - before, streakDays: streaks.get(gameId) ?? null });
    }
    // 名次不变：无变化行
  }
  for (const { gameId, rank } of previous) {
    if (!curByGame.has(gameId)) {
      changes.push({ gameId, previousRank: rank, currentRank: 0, changeType: "out", changeAmount: 0, streakDays: null });
    }
  }
  return changes;
}

/**
 * 连续在榜天数：按成功的快照日期序列（倒序、不重不漏）和每次快照的在榜集合，
 * 从最近一次快照往前数该游戏连续出现的天数（最近快照出现即第 1 天）。
 * 采集失败造成的日期缺口会打断计数——这正是状态机的约束（失败不该贡献连续性）。
 */
export function streakDays(datesDescending: readonly string[], presentByDate: ReadonlyArray<ReadonlySet<number>>, gameId: number): number {
  for (let i = 0; i < datesDescending.length; i++) {
    if (!presentByDate[i]?.has(gameId)) return i;
  }
  return datesDescending.length;
}
