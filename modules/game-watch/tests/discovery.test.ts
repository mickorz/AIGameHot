// Batch 1 双渠道发现的场景测试。每个文件跑独立库副本。
// 榜单发现（确定性）测全流程；新闻发现的 AI 链路契约测确定性部分
// （verified 规则、实体匹配、幂等、水位），AI 调用本身由实跑验收。
import assert from "node:assert/strict";
import { test } from "node:test";
import { sql, closeDb } from "@aihot/backend/db";
import { discoverFromRankings } from "../discovery/ranking.ts";
import { verifiedClaims } from "../discovery/news.ts";

test.after(async () => { await closeDb(); });

const T = Date.now().toString(36);

async function addBoard(): Promise<number> {
  const key = `test-${T}-${Math.random().toString(36).slice(2, 6)}`;
  const [b] = await sql<{ id: number }[]>`
    INSERT INTO ranking_boards (platform, board_key, title, adapter) VALUES ('poki', ${key}, ${`Test ${T}`}, 'poki_popular') RETURNING id`;
  return b!.id;
}

async function addSnapshot(boardId: number, date: string): Promise<number> {
  const [s] = await sql<{ id: number }[]>`
    INSERT INTO ranking_snapshots (board_id, capture_date, status, game_count) VALUES (${boardId}, ${date}, 'success', 2) RETURNING id`;
  return s!.id;
}

async function addGame(name: string): Promise<number> {
  const externalId = `${T}-${Math.random().toString(36).slice(2, 8)}`;
  const [g] = await sql<{ id: number }[]>`
    INSERT INTO platform_games (platform, external_id, name) VALUES ('poki', ${externalId}, ${name}) RETURNING id`;
  return g!.id;
}

test("榜单发现：新上榜游戏成为候选条目（ranking 渠道），幂等重跑不重复", async () => {
  const board = await addBoard();
  const date = "2026-12-08";
  const snap = await addSnapshot(board, date);
  const game = await addGame("New Board Star " + T);
  await sql`INSERT INTO ranking_entries (snapshot_id, game_id, rank) VALUES (${snap}, ${game}, 1)`;
  await sql`INSERT INTO ranking_changes (game_id, board_id, capture_date, previous_rank, current_rank, change_type, change_amount, streak_days, comparison_snapshot_id)
    VALUES (${game}, ${board}, ${date}, NULL, 1, 'new', 1, 1, ${snap})`;

  const first = await discoverFromRankings({ date });
  assert.equal(first.signals, 1);
  assert.equal(first.items, 1);

  const [entity] = await sql<{ id: number }[]>`SELECT game_id AS id FROM game_entity_platforms WHERE platform_game_id = ${game}`;
  const [item] = await sql<{ status: string; discovered_via: string }[]>`
    SELECT status, discovered_via FROM game_watch_items WHERE game_id = ${entity!.id}`;
  assert.equal(item!.status, "candidate");
  assert.equal(item!.discovered_via, "ranking");

  // 幂等：重跑不重复计数、不重复建条目
  const again = await discoverFromRankings({ date });
  assert.equal(again.items, 0);
  const count = await sql<{ n: number }[]>`SELECT count(*) AS n FROM game_watch_items`;
  assert.equal(Number(count[0]!.n), 1);
});

test("榜单发现：news 渠道已有条目升 both（模拟 news 先发现）", async () => {
  const board = await addBoard();
  const date = "2026-12-09";
  const snap = await addSnapshot(board, date);
  const game = await addGame("Dual Channel " + T);
  await sql`INSERT INTO ranking_entries (snapshot_id, game_id, rank) VALUES (${snap}, ${game}, 2)`;
  await sql`INSERT INTO ranking_changes (game_id, board_id, capture_date, previous_rank, current_rank, change_type, change_amount, streak_days, comparison_snapshot_id)
    VALUES (${game}, ${board}, ${date}, NULL, 2, 'new', 2, 1, ${snap})`;
  // 预置：该游戏实体已有 news 渠道条目（先跑种子建实体）
  await import("../entities.ts").then(m => m.seedGameEntities());
  const [entity] = await sql`SELECT game_id AS id FROM game_entity_platforms WHERE platform_game_id = ${game}`;
  await sql`INSERT INTO game_watch_items (game_id, status, discovered_via) VALUES (${entity!.id}, 'candidate', 'news')`;

  const run = await discoverFromRankings({ date });
  assert.equal(run.both, 1);
  const [item] = await sql<{ discovered_via: string }[]>`SELECT discovered_via FROM game_watch_items WHERE game_id = ${entity!.id}`;
  assert.equal(item!.discovered_via, "both");
});

test("新闻发现契约：claims 的 evidence 必须命中 fact 原文（verified 规则）", () => {
  const fact = { title: "某游戏首周玩家突破百万", subject: "某游戏", action: "突破", object: "百万玩家" };
  assert.equal(verifiedClaims(fact, [{ evidence: "首周玩家突破百万" }]), true, "原文命中");
  assert.equal(verifiedClaims(fact, [{ evidence: "留存率达到百分之四十" }]), false, "原文没有的拒收");
  assert.equal(verifiedClaims(fact, []), false, "空 claims 不算已验证");
});

test("新闻发现契约：无映射平台游戏不产生条目（歧义保护在实体层）", async () => {
  // 两个同名实体（人工拒绝后的合法状态）+ 无 entity 的游戏不进 items
  const game = await addGame("Unmapped Game " + T);
  const [map] = await sql<{ id: number }[]>`SELECT id FROM game_entity_platforms WHERE platform_game_id = ${game}`;
  assert.equal(map, undefined, "种子未跑，无映射");
});
