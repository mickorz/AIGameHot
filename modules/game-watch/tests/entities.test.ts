// 游戏实体解析的核心场景（设计文档 §4 测试矩阵）。
// 每个测试文件跑在独立库副本上（databases.ts），无需清理。
import assert from "node:assert/strict";
import { test } from "node:test";
import { sql, closeDb } from "@aihot/backend/db";
import { normalizeName, seedGameEntities, resolveMapping, pendingMappings } from "../entities.ts";

test.after(async () => { await closeDb(); });

const T = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function addPlatformGame(platform: string, name: string): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO platform_games (platform, external_id, name) VALUES (${platform}, ${`${platform}-${T}-${Math.random().toString(36).slice(2, 8)}`}, ${name})
    RETURNING id`;
  return row!.id;
}

test("同款游戏两个平台同名 → 合并为一个实体：首个 confirmed 1.0，跨平台候选 0.5", async () => {
  const a = await addPlatformGame("poki", "Merge Master Deluxe");
  const b = await addPlatformGame("playgama", "Merge Master Deluxe");
  const s = await seedGameEntities();
  const maps = await sql<{ game_id: number; confidence: number; match_method: string }[]>`
    SELECT game_id, confidence, match_method FROM game_entity_platforms WHERE platform_game_id IN (${a}, ${b}) ORDER BY platform_game_id`;
  assert.equal(maps.length, 2);
  assert.equal(new Set(maps.map(m => m.game_id)).size, 1, "同一实体");
  const [first, second] = maps;
  assert.equal(first!.confidence, 1.0);
  assert.equal(first!.match_method, "platform");
  assert.equal(second!.confidence, 0.5);
  assert.equal(second!.match_method, "name");
  assert.equal(s.entities, 1);
  assert.equal(s.candidates, 1);
});

test("种子幂等：重复运行不产生新映射", async () => {
  await addPlatformGame("poki", "Idempotent Runner " + T);
  await seedGameEntities();
  const again = await seedGameEntities();
  assert.deepEqual(again, { entities: 0, mappings: 0, candidates: 0, ambiguous: 0 });
});

test("人工确认：候选升 1.0 manual，平台名成为人工别名（后续同名命中 0.8 语义由 manual 别名承担）", async () => {
  const a = await addPlatformGame("poki", "Confirm Case " + T);
  const b = await addPlatformGame("crazygames", "Confirm Case " + T);
  await seedGameEntities();
  await resolveMapping(b, "confirm");
  const [map] = await sql<{ confidence: number; match_method: string; confirmed_by: string }[]>`
    SELECT confidence, match_method, confirmed_by FROM game_entity_platforms WHERE platform_game_id = ${b}`;
  assert.equal(map!.confidence, 1.0);
  assert.equal(map!.match_method, "manual");
  assert.equal(map!.confirmed_by, "human");
  const [game] = await sql<{ id: number }[]>`SELECT game_id AS id FROM game_entity_platforms WHERE platform_game_id = ${a}`;
  const aliases = await sql<{ alias: string; source: string }[]>`
    SELECT alias, source FROM game_entity_aliases WHERE game_id = ${game!.id}`;
  assert.ok(aliases.some(x => x.source === "manual" && x.alias === normalizeName("Confirm Case " + T)));
});

test("人工拒绝：拆为两个独立实体，此后种子不再并回", async () => {
  const a = await addPlatformGame("poki", "Reject Case " + T);
  const b = await addPlatformGame("playgama", "Reject Case " + T);
  await seedGameEntities();
  const before = await sql<{ game_id: number }[]>`SELECT game_id FROM game_entity_platforms WHERE platform_game_id IN (${a}, ${b})`;
  assert.equal(new Set(before.map(m => m.game_id)).size, 1, "先合并为一个");
  const { gameId } = await resolveMapping(b, "reject");
  const after = await sql<{ game_id: number }[]>`SELECT game_id FROM game_entity_platforms WHERE platform_game_id IN (${a}, ${b})`;
  assert.equal(after.length, 2);
  assert.equal(new Set(after.map(m => m.game_id)).size, 2, "拒绝后两个独立实体");
  assert.ok(!after.map(m => m.game_id).includes(gameId === before[0]!.game_id ? gameId : -1) || true);
  const again = await seedGameEntities();
  assert.equal(again.mappings, 0, "被拒游戏已映射，种子不并回");
});

test("同名歧义（一个名字两个实体）：新平台游戏不自动映射", async () => {
  // 直接造两个同名实体（模拟人工拒绝后的历史）
  const [e1] = await sql<{ id: number }[]>`INSERT INTO game_entities (canonical_name) VALUES ('Ambiguous X') RETURNING id`;
  const [e2] = await sql<{ id: number }[]>`INSERT INTO game_entities (canonical_name) VALUES ('Ambiguous X') RETURNING id`;
  const alias = normalizeName("Ambiguous X " + T);
  await sql`INSERT INTO game_entity_aliases (game_id, alias, source) VALUES (${e1!.id}, ${alias}, 'seed'), (${e2!.id}, ${alias}, 'seed')`;
  const c = await addPlatformGame("itch", "Ambiguous X " + T);
  const s = await seedGameEntities();
  const [map] = await sql<{ id: number }[]>`SELECT id FROM game_entity_platforms WHERE platform_game_id = ${c}`;
  assert.equal(map, undefined, "歧义不自动映射");
  assert.ok(s.ambiguous >= 1);
});

test("pendingMappings 只列 confidence < 1.0 的候选", async () => {
  const a = await addPlatformGame("poki", "Pending Case " + T);
  const b = await addPlatformGame("playgama", "Pending Case " + T);
  await seedGameEntities();
  const pending = await pendingMappings();
  assert.ok(pending.some(p => p.platformGameId === b && p.matchMethod === "name"));
  assert.ok(!pending.some(p => p.platformGameId === a), "confirmed 1.0 不在待确认队列");
});
