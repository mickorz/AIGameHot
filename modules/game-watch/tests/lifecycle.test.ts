// Batch 4A 生命周期状态机（纯函数）测试。
import assert from "node:assert/strict";
import { test } from "node:test";
import { closeDb } from "@aihot/backend/db";
import { targetStatus } from "../lifecycle/transition.ts";

test.after(async () => { await closeDb(); });

test("candidate：两类有效信号（coverage≥0.5 且 ≥2 维）→ watching", () => {
  assert.equal(targetStatus("candidate", { watchScore: 60, coverage: 0.65, validDimensions: 2, researchDone: true, recentWatchScores: [], daysSinceEvidence: 1, hasSignalToday: false })?.status, "watching");
  assert.equal(targetStatus("candidate", { watchScore: 90, coverage: 0.3, validDimensions: 1, researchDone: false, recentWatchScores: [], daysSinceEvidence: 1, hasSignalToday: false }), null, "单维度不升级");
});

test("watching：关注分≥75 + coverage≥0.65 + 研究完成 → featured；门槛不满足保持", () => {
  assert.equal(targetStatus("watching", { watchScore: 78, coverage: 0.7, validDimensions: 3, researchDone: true, recentWatchScores: [], daysSinceEvidence: 1, hasSignalToday: false })?.status, "featured");
  assert.equal(targetStatus("watching", { watchScore: 78, coverage: 0.6, validDimensions: 3, researchDone: true, recentWatchScores: [], daysSinceEvidence: 1, hasSignalToday: false }), null, "覆盖不足不升级");
  assert.equal(targetStatus("watching", { watchScore: 78, coverage: 0.7, validDimensions: 3, researchDone: false, recentWatchScores: [], daysSinceEvidence: 1, hasSignalToday: false }), null, "研究未完成不升级");
});

test("featured：连续 3 次评分低于 50 → cooling（阈值分离防抖动）", () => {
  assert.equal(targetStatus("featured", { watchScore: 45, coverage: 0.7, validDimensions: 3, researchDone: true, recentWatchScores: [45, 42, 48], daysSinceEvidence: 1, hasSignalToday: false })?.status, "cooling");
  assert.equal(targetStatus("featured", { watchScore: 45, coverage: 0.7, validDimensions: 3, researchDone: true, recentWatchScores: [45, 60, 48], daysSinceEvidence: 1, hasSignalToday: false }), null, "非连续低分保持");
});

test("cooling：30 天无证据且低分 → archived；当日信号 → watching", () => {
  assert.equal(targetStatus("cooling", { watchScore: 30, coverage: 0.5, validDimensions: 2, researchDone: true, recentWatchScores: [30, 28], daysSinceEvidence: 31, hasSignalToday: false })?.status, "archived");
  assert.equal(targetStatus("cooling", { watchScore: 30, coverage: 0.5, validDimensions: 2, researchDone: true, recentWatchScores: [30], daysSinceEvidence: 0, hasSignalToday: true })?.status, "watching", "强信号唤醒");
});

test("当日新信号：candidate 直升 watching（新游戏不被历史不足淘汰）", () => {
  assert.equal(targetStatus("candidate", { watchScore: null, coverage: 0, validDimensions: 0, researchDone: false, recentWatchScores: [], daysSinceEvidence: 0, hasSignalToday: true })?.status, "watching");
});
