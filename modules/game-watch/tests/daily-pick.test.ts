// Batch 4.2 Daily Pick 测试：确定性筛选 + 幂等落库。
import assert from "node:assert/strict";
import { test } from "node:test";
import { sql, closeDb } from "@aihot/backend/db";
import { selectFromRows, runDailyPick, type CandidateRow } from "../daily-pick/selector.ts";


test.after(async () => { await closeDb(); });

function row(gameId: number, over: Partial<CandidateRow> = {}): CandidateRow {
  return {
    game_id: gameId, name: `Game ${gameId}`, platforms: ["poki"],
    market_score: 70, momentum: 60, research_score: 70, developer_value_score: 70,
    watch_score: 70, coverage: 0.8, all_inference: false, mechanics: ["Merge"],
    mvp_suggestion: null, url: `https://poki.com/en/g/game-${gameId}`, cover_url: null,
    ...over,
  };
}

test("筛选：正向动能排前、稳定排后", () => {
  const rows = [
    row(1, { name: "Stable High", market_score: 90, momentum: 30, watch_score: 80 }),
    row(2, { name: "Rising Star", market_score: 65, momentum: 70, watch_score: 60 }),
  ];
  const r = selectFromRows("2026-12-08", rows);
  assert.equal(r.pickType, "featured");
  assert.equal(r.name, "Rising Star", "正向动能优先于综合分");
});

test("筛选：无合格候选 → none", () => {
  const r = selectFromRows("2026-12-08", [row(9, { market_score: null })]);
  assert.equal(r.pickType, "none");
  assert.equal(r.gameId, null);
});

test("纯 inference 画像降为 research_candidate", () => {
  const rows = [row(10, { all_inference: true, research_score: 55, momentum: null })];
  const r = selectFromRows("2026-12-08", rows);
  assert.equal(r.pickType, "research_candidate");
});

test("7 天内已推荐过的排后", () => {
  const recentIds = new Set([1]);
  const rows = [
    row(1, { name: "Already Picked", watch_score: 95, momentum: null }),
    row(2, { name: "Fresh Pick", watch_score: 70, momentum: 70 }),
  ];
  const r = selectFromRows("2026-12-08", rows, recentIds);
  assert.equal(r.name, "Fresh Pick", "已推荐过的排后");
});

test("全 ignored → none", () => {
  const r = selectFromRows("2026-12-08", []);
  assert.equal(r.pickType, "none");
});

test("集成：runDailyPick 幂等落库（同日重复执行结果不变）", async () => {
  const T2 = Date.now().toString(36);
  const [entity] = await sql<{ id: number }[]>`INSERT INTO game_entities (canonical_name) VALUES (${"Daily Pick Case " + T2}) RETURNING id`;
  const [game] = await sql<{ id: number }[]>`
    INSERT INTO platform_games (platform, external_id, name) VALUES ('poki', ${"dpc-" + T2}, ${"Daily Pick Case " + T2}) RETURNING id`;
  await sql`INSERT INTO game_entity_platforms (game_id, platform_game_id, confidence, match_method) VALUES (${entity!.id}, ${game!.id}, 1.0, 'platform')`;
  const [board] = await sql<{ id: number }[]>`INSERT INTO ranking_boards (platform, board_key, title, adapter) VALUES ('poki', ${"dpc-" + T2}, 'DPC', 'poki_popular') RETURNING id`;
  const [snap] = await sql<{ id: number }[]>`INSERT INTO ranking_snapshots (board_id, capture_date, status, game_count) VALUES (${board!.id}, current_date, 'success', 10) RETURNING id`;
  await sql`INSERT INTO ranking_entries (snapshot_id, game_id, rank, metrics) VALUES (${snap!.id}, ${game!.id}, 3, ${sql.json({ url: "https://poki.com/en/g/dpc" } as never)})`;
  await sql`INSERT INTO ranking_changes (game_id, board_id, capture_date, previous_rank, current_rank, change_type, change_amount, streak_days, comparison_snapshot_id)
    VALUES (${game!.id}, ${board!.id}, current_date, NULL, 1, 'new', 1, 1, ${snap!.id})`;
  await sql`INSERT INTO game_watch_scores (game_id, market_score, watch_score, coverage) VALUES (${entity!.id}, 72, 68, 0.65)`;
  await sql`INSERT INTO game_watch_assessments (game_id, evidence_fingerprint, research_score, developer_value_score, prompt_version)
    VALUES (${entity!.id}, ${"dpc-fp-" + T2}, 68, 62, '1')`;
  const date = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const r1 = await runDailyPick(date);
  const r2 = await runDailyPick(date);
  assert.equal(r1.pickType, r2.pickType);
  assert.equal(r1.gameId, r2.gameId);

  console.log("DEBUG rows count:", (await import("@aihot/backend/db")).sql`SELECT count(*) AS n FROM game_watch_items`.then(r => r[0].n));
});
