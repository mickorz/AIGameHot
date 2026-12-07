// Batch 2 评分引擎测试：纯函数（百分位/斜率/市场/新闻/综合）+ 集成落库。
import assert from "node:assert/strict";
import { test } from "node:test";
import { sql, closeDb } from "@aihot/backend/db";
import { relativePercentile, slope, marketScore, loadMarketInputs } from "../scoring/market.ts";
import { newsScore } from "../scoring/news.ts";
import { computeWatchScore, computeAllScores } from "../scoring/score.ts";

test.after(async () => { await closeDb(); });

test("相对百分位：跨榜单可比、越界无效", () => {
  assert.equal(relativePercentile(1, 30), 100);
  assert.equal(relativePercentile(30, 30), 0);
  assert.equal(Math.round(relativePercentile(15, 30)!), 52);
  assert.equal(relativePercentile(1, 1), 100);
  assert.equal(relativePercentile(2, 1), null);
  assert.equal(relativePercentile(0, 30), null);
});

test("斜率：X 轴用真实天数差——不连续日期不被当连续序号", () => {
  assert.ok(slope([[0, 10], [1, 30], [2, 50], [3, 70], [4, 90]]) > 0);
  assert.ok(slope([[0, 90], [1, 70], [2, 50], [3, 30], [4, 10]]) < 0);
  assert.equal(slope([[0, 50], [1, 50], [2, 50], [3, 50]]), 0);
  assert.equal(slope([[0, 50]]), 0);
  // 同样涨 40 分：隔 4 天的斜率应是连续 1 天的 1/4
  const dense = slope([[0, 50], [1, 90]]);
  const sparse = slope([[0, 50], [4, 90]]);
  assert.ok(Math.abs(sparse - dense / 4) < 0.01, `稀疏斜率应稀疏：${dense} vs ${sparse}`);
});

test("市场表现：持续上升得高分、数据不足无效、play 缺失不扣分", () => {
  const mkDays = (values: number[]) => values.map((v, i) => ({ date: `2026-12-0${i + 1}`, percentile: v }));
  const rising = marketScore({ dailyBest: mkDays([20, 40, 60, 80, 95]), snapshotDays: 5, onBoardDays: 5, boardCount: 2, daysSinceFirstSeen: 2, playPercentile: null });
  assert.equal(rising.valid, true);
  assert.ok(rising.score > 60, `上升序列应得高分，得 ${rising.score}`);
  const flat = marketScore({ dailyBest: mkDays([50, 50, 50, 50, 50, 50, 50]), snapshotDays: 7, onBoardDays: 7, boardCount: 1, daysSinceFirstSeen: 30, playPercentile: null });
  assert.ok(flat.score < rising.score);
  // play 缺失（null）与 play=50 的分差只应来自 5% 权重，而不是 0 分惩罚
  const withPlay = marketScore({ dailyBest: mkDays([20, 40, 60, 80, 95]), snapshotDays: 5, onBoardDays: 5, boardCount: 2, daysSinceFirstSeen: 2, playPercentile: 50 });
  assert.ok(Math.abs(withPlay.score - rising.score) < 6, `缺失按剔除而非 0：${rising.score} vs ${withPlay.score}`);
  const thin = marketScore({ dailyBest: mkDays([50]), snapshotDays: 1, onBoardDays: 1, boardCount: 1, daysSinceFirstSeen: 1, playPercentile: null });
  assert.equal(thin.valid, false, "单日数据无效");
});

test("新闻评分：独立来源与新鲜度主导，无证据无效", () => {
  const none = newsScore([]);
  assert.equal(none.valid, false);
  const one = newsScore([{ eventType: "game_launch", verified: true, daysAgo: 2, independentSources: 1 }]);
  const multi = newsScore([{ eventType: "breakout_case", verified: true, daysAgo: 1, independentSources: 4 }]);
  assert.ok(multi.score > one.score);
  assert.ok(one.score > 0);
  const stale = newsScore([{ eventType: "game_launch", verified: false, daysAgo: 60, independentSources: 1 }]);
  assert.ok(stale.score < one.score, "陈旧未验证得分低");
});

test("综合分：缺失维度剔除重归一，coverage 如实反映", () => {
  const full = computeWatchScore(90, 80, 85, 90, 4);
  assert.equal(full.coverage, 1);
  const newsOnly = computeWatchScore(null, 95, null, null, 2);
  assert.equal(newsOnly.watchScore, 95, "唯一有效维度的暂定分等于该维度分");
  assert.equal(Math.round(newsOnly.coverage * 100) / 100, 0.2, "新闻维度权重 20%");
  const none = computeWatchScore(null, null, null, null, 0);
  assert.equal(none.watchScore, null);
  assert.equal(none.coverage, 0);
});

test("集成：候选条目评分落库、同日重算幂等", async () => {
  const T = Date.now().toString(36);
  // 造一个有排名历史的实体
  const [entity] = await sql<{ id: number }[]>`INSERT INTO game_entities (canonical_name) VALUES (${"Score Case " + T}) RETURNING id`;
  const [game] = await sql<{ id: number }[]>`
    INSERT INTO platform_games (platform, external_id, name) VALUES ('poki', ${'score-' + T}, ${'Score Case ' + T}) RETURNING id`;
  await sql`INSERT INTO game_entity_platforms (game_id, platform_game_id, confidence, match_method) VALUES (${entity!.id}, ${game!.id}, 1.0, 'platform')`;
  const [board] = await sql<{ id: number }[]>`
    INSERT INTO ranking_boards (platform, board_key, title, adapter) VALUES ('poki', ${'score-' + T}, 'S', 'poki_popular') RETURNING id`;
  await sql`INSERT INTO game_watch_items (game_id, status, discovered_via) VALUES (${entity!.id}, 'candidate', 'ranking')`;
  for (const [i, date] of ["2026-12-06", "2026-12-07"].entries()) {
    const [snap] = await sql<{ id: number }[]>`
      INSERT INTO ranking_snapshots (board_id, capture_date, status, game_count) VALUES (${board!.id}, ${date}, 'success', 10) RETURNING id`;
    await sql`INSERT INTO ranking_entries (snapshot_id, game_id, rank) VALUES (${snap!.id}, ${game!.id}, ${i === 0 ? 6 : 2})`;
  }

  const first = await computeAllScores();
  assert.ok(first.games >= 1);
  const [row] = await sql<{ market_score: number | null; watch_score: number | null; coverage: number }[]>`
    SELECT market_score, watch_score, coverage FROM game_watch_scores WHERE game_id = ${entity!.id} AND algorithm_version = 1`;
  assert.notEqual(row, undefined, "评分已落库");
  assert.notEqual(row!.market_score, null, "有两日排名，市场分有效");
  assert.notEqual(row!.watch_score, null);
  assert.ok((row!.coverage ?? 0) > 0);

  // 同日重算：幂等（覆盖当日行，不堆积）
  await computeAllScores();
  const count = await sql<{ n: number }[]>`
    SELECT count(*) AS n FROM game_watch_scores WHERE game_id = ${entity!.id} AND algorithm_version = 1 AND computed_at::date = current_date`;
  assert.equal(Number(count[0]!.n), 1, "同日同版本只有一行");
});

test("持续性边界（Batch 2.1）：7 个成功快照日只上榜 2 天 → 28.6%，失败日不计分母", async () => {
  const T = Date.now().toString(36);
  const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
  const [entity] = await sql<{ id: number }[]>`INSERT INTO game_entities (canonical_name, first_seen_at) VALUES (${"Persist Case " + T}, now() - interval '2 days') RETURNING id`;
  const [game] = await sql<{ id: number }[]>`
    INSERT INTO platform_games (platform, external_id, name) VALUES ('poki', ${"persist-" + T}, ${"Persist Case " + T}) RETURNING id`;
  await sql`INSERT INTO game_entity_platforms (game_id, platform_game_id, confidence, match_method) VALUES (${entity!.id}, ${game!.id}, 1.0, 'platform')`;
  const [board] = await sql<{ id: number }[]>`
    INSERT INTO ranking_boards (platform, board_key, title, adapter) VALUES ('poki', ${"persist-" + T}, 'P', 'poki_popular') RETURNING id`;
  await sql`INSERT INTO game_watch_items (game_id, status, discovered_via) VALUES (${entity!.id}, 'candidate', 'ranking')`;
  // 窗口内 8 天（offset 0..7）：offset 0..6 成功（7 天）、offset 7 失败
  for (let offset = 0; offset <= 7; offset++) {
    const status = offset === 7 ? "failed" : "success";
    const [snap] = await sql<{ id: number }[]>`
      INSERT INTO ranking_snapshots (board_id, capture_date, status, game_count) VALUES (${board!.id}, ${day(offset)}, ${status}, 10) RETURNING id`;
    // 游戏只上榜 offset 0 与 3 两天
    if (status === "success" && (offset === 0 || offset === 3)) {
      await sql`INSERT INTO ranking_entries (snapshot_id, game_id, rank) VALUES (${snap!.id}, ${game!.id}, ${offset === 0 ? 6 : 2})`;
    }
  }
  const inputs = await loadMarketInputs(entity!.id);
  assert.equal(inputs.snapshotDays, 7, "可用日：7 个成功日（失败日不计）");
  assert.equal(inputs.onBoardDays, 2, "在榜日：2");
  const result = marketScore(inputs);
  assert.ok(result.valid);
  assert.ok(Math.abs(result.sub.persistence - 28.57) < 0.5, `持续性应约 28.6%（2/7），得 ${result.sub.persistence}`);
  // 斜率 X 轴用真实日期：offset 0→3 差 3 天
  assert.equal(inputs.dailyBest.length, 2);
});
