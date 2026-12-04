import assert from "node:assert/strict";
import { test } from "node:test";
import { ALGORITHM_VERSION, computeChanges, streakDays } from "../compare.ts";

test("首次对比（无上一快照）全部记为 new，连续在榜从 1 天起算", () => {
  const changes = computeChanges([], [{ gameId: 1, rank: 1 }, { gameId: 2, rank: 2 }], new Map([[1, 1], [2, 1]]));
  assert.deepEqual(changes, [
    { gameId: 1, previousRank: null, currentRank: 1, changeType: "new", changeAmount: 1, streakDays: 1 },
    { gameId: 2, previousRank: null, currentRank: 2, changeType: "new", changeAmount: 2, streakDays: 1 },
  ]);
});

test("上升、下降、不变、跌出各产生正确的变化行", () => {
  const previous = [{ gameId: 1, rank: 1 }, { gameId: 2, rank: 2 }, { gameId: 3, rank: 3 }];
  const current = [{ gameId: 2, rank: 1 }, { gameId: 1, rank: 2 }, { gameId: 4, rank: 3 }];
  const changes = computeChanges(previous, current);
  assert.deepEqual(changes, [
    { gameId: 2, previousRank: 2, currentRank: 1, changeType: "up", changeAmount: 1, streakDays: null },
    { gameId: 1, previousRank: 1, currentRank: 2, changeType: "down", changeAmount: 1, streakDays: null },
    { gameId: 4, previousRank: null, currentRank: 3, changeType: "new", changeAmount: 3, streakDays: 1 },
    { gameId: 3, previousRank: 3, currentRank: 0, changeType: "out", changeAmount: 0, streakDays: null },
  ]);
});

test("名次不变不产生变化行", () => {
  const same = [{ gameId: 7, rank: 4 }];
  assert.deepEqual(computeChanges(same, same), []);
});

test("连续在榜天数按成功快照序列计数；采集缺口不打断游戏自身的连续性", () => {
  // 日期倒序（最近在前）。12-03 采集失败缺席：成功快照序列里没有它，
  // 连续在榜按游戏出现过的成功快照连续计数。
  const dates = ["2026-12-04", "2026-12-02", "2026-12-01"]; // 12-03 采集失败缺席
  const present = [new Set([1, 2]), new Set([1, 2]), new Set([1])];
  assert.equal(streakDays(dates, present, 1), 3); // 三次成功快照都在榜
  assert.equal(streakDays(dates, present, 2), 2); // 12-02 与 12-01 在榜（12-04 不在）
  assert.equal(streakDays(dates, present, 9), 0); // 从未在榜
  assert.equal(ALGORITHM_VERSION, 1);
});
