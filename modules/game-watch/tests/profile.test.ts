// Batch 3 测试：词表归一化、趋势聚合门槛（纯函数）、证据校验、可行性映射。
import assert from "node:assert/strict";
import { test } from "node:test";
import { closeDb } from "@aihot/backend/db";
import { normalizeGenre } from "../taxonomy/genres.ts";
import { normalizeMechanic, mechanicCategory } from "../taxonomy/mechanics.ts";
import { normalizeProfile } from "../taxonomy/normalize.ts";
import { aggregateTrends, type AggInput } from "../trends/aggregate.ts";
import { validateQuotes, feasibilityScore, type Assessment } from "../analysis/profile.ts";

test.after(async () => { await closeDb(); });

test("词表归一化：变体命中标准词、未收录返回 null 不硬猜", () => {
  assert.equal(normalizeGenre("casual"), "Casual");
  assert.equal(normalizeGenre("超休闲"), "Casual");
  assert.equal(normalizeGenre("Puzzle"), "Puzzle");
  assert.equal(normalizeGenre("恋爱养成"), null, "词表外返回 null 待人工归一");
  assert.equal(normalizeMechanic("merging"), "Merge");
  assert.equal(normalizeMechanic("tower-defense"), "Tower Defense");
  assert.equal(normalizeMechanic("合成"), "Merge");
  assert.equal(normalizeMechanic("太空歌剧"), null);
  assert.equal(mechanicCategory("Merge"), "core");
  assert.equal(mechanicCategory("PvP"), "social");
});

test("画像归一化：标准词参与统计、未收录进 pending", () => {
  const n = normalizeProfile({ genrePrimary: "Casual", genreSecondary: ["超休闲"], mechanics: ["merging", "太空歌剧", "PvP"] });
  assert.equal(n.genrePrimary, "Casual");
  assert.deepEqual(n.mechanics, ["Merge", "PvP"]);
  assert.deepEqual(n.pendingMechanics, ["太空歌剧"], "词表外机制进 pending");
});

test("趋势聚合：3 款门槛、真实动能判定增长、平台并集、单爆款不成趋势", () => {
  // 4.1：momentum 是独立输入（回归动能），不再由市场分推导；platforms 是平台名数组
  const g = (gameId: number, genre: string, mechs: string[], market: number | null, momentum: number | null, platforms: string[]): AggInput =>
    ({ gameId, genreKey: genre, mechanics: mechs, platforms, marketScore: market, momentum });
  // Merge+Casual：4 款、3 有效、2 增长、多平台 → cross_platform
  const rows = aggregateTrends([
    g(1, "Casual", ["Merge", "Collection"], 90, 60, ["poki"]),
    g(2, "Casual", ["Merge", "Collection"], 70, 55, ["playgama"]),
    g(3, "Casual", ["Merge", "Collection"], 45, 45, ["poki"]), // 动能 45 < 50：不算增长
    g(4, "Casual", ["Merge", "Collection"], null, null, ["itch"]),
    g(5, "Puzzle", ["Physics"], 95, 80, ["poki"]), // 单爆款（另一组合）
    g(6, "Action", ["Shooter"], null, null, ["poki"]),
  ]);
  const merge = rows.find(r => r.mechanicsKey.includes("Merge"))!;
  assert.equal(merge.trendStatus, "cross_platform");
  assert.equal(merge.gameCount, 4);
  assert.equal(merge.marketValidGameCount, 3);
  assert.equal(merge.growingGameCount, 2);
  const solo = rows.find(r => r.mechanicsKey === "Physics")!;
  assert.equal(solo.trendStatus, "insufficient_data", "单款爆款不成趋势");
  assert.equal(solo.growingGameCount, 1);
  // 3 有效但只 1 款增长 → trend_candidate（非 emerging）
  const rows2 = aggregateTrends([
    g(11, "Arcade", ["io"], 90, 70, ["poki"]), g(12, "Arcade", ["io"], 45, 40, ["poki"]), g(13, "Arcade", ["io"], 40, 42, ["poki"]),
  ]);
  assert.equal(rows2[0]!.trendStatus, "trend_candidate");
});

test("趋势聚合：品类未归一不参与统计；同一游戏跨平台不虚增游戏数", () => {
  const rows = aggregateTrends([{ gameId: 1, genreKey: null, mechanics: ["Merge"], platforms: ["poki"], marketScore: 80, momentum: 80 }]);
  assert.equal(rows.length, 0);
  // 每行输入 = 一个 game_entity（聚合层去重的契约），同一实体多平台应作为一行传入
  const one = aggregateTrends([{ gameId: 2, genreKey: "Casual", mechanics: ["Merge"], platforms: ["poki", "playgama"], marketScore: 80, momentum: 80 }]);
  assert.equal(one[0]!.gameCount, 1, "一个实体一行，不虚增");
  assert.equal(one[0]!.platformCount, 2);
});

test("证据校验：AI 引文必须命中证据包原文", () => {
  const pack = {
    gameId: 1, canonicalName: "Merge Master", platformGames: [{ platform: "poki", name: "Merge Master", boardTitles: ["Poki Popular"] }],
    newsClaims: [], fingerprint: "x",
  };
  const withQuote = (quote: string | undefined) => ({ mechanicEvidence: [{ mechanic: "Merge", evidence: quote ? [{ type: "inference" as const, quote }] : [] }] }) as unknown as Assessment;
  assert.equal(validateQuotes(pack, withQuote("Merge Master")).valid, true);
  assert.equal(validateQuotes(pack, withQuote("actually observed gameplay")).valid, false, "原文没有的引文拒收");
});

test("可行性映射：low/none 得高分、unknown 全缺返回 null", () => {
  const easy: Assessment["feasibility"] = {
    technicalComplexity: "low", artRequirements: "low", levelProduction: "low",
    networkDependency: "none", replicationDifficulty: "low", h5Suitability: "high",
    mvpSuggestion: null, risks: [],
  };
  assert.ok(feasibilityScore(easy)! > 90);
  const unknowns: Assessment["feasibility"] = {
    technicalComplexity: "unknown", artRequirements: "unknown", levelProduction: "unknown",
    networkDependency: "unknown", replicationDifficulty: "unknown", h5Suitability: "unknown",
    mvpSuggestion: null, risks: [],
  };
  assert.equal(feasibilityScore(unknowns), null, "全部 unknown 不产生分数");
});
