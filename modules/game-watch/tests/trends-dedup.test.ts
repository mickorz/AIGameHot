// Batch 4.1 补丁：趋势聚合的画像多版本去重（评审 P0）。
// 场景：UNIQUE(game_id, evidence_fingerprint, prompt_version) 允许同游戏证据变化后
// 产生多条 assessment——趋势装配层必须每实体只取最新一条，否则虚构游戏数与增长数。
import assert from "node:assert/strict";
import { test } from "node:test";
import { sql, closeDb } from "@aihot/backend/db";
import { computeTrends } from "../trends/aggregate.ts";
import { seedGameEntities } from "../entities.ts";

test.after(async () => { await closeDb(); });

const T = Date.now().toString(36);

async function addGame(label: string): Promise<number> {
  const externalId = `${label}-${T}`;
  const name = `${label} ${T}`;
  const [g] = await sql<{ id: number }[]>`
    INSERT INTO platform_games (platform, external_id, name) VALUES ('poki', ${externalId}, ${name}) RETURNING id`;
  return g!.id;
}

test("同游戏 3 个证据版本 + 另 2 款各 1 版本：gameCount=3，无重复 id，门槛不虚增", async () => {
  const gameA = await addGame("Dup Game A");
  const gameB = await addGame("Dup Game B");
  const gameC = await addGame("Dup Game C");
  await seedGameEntities();
  const ids = await sql<{ game_id: number; platform_game_id: number }[]>`
    SELECT game_id, platform_game_id FROM game_entity_platforms WHERE platform_game_id IN (${gameA}, ${gameB}, ${gameC})`;
  const entityOf = (platformGameId: number) => ids.find(i => i.platform_game_id === platformGameId)!.game_id;

  // Game A 三条不同 evidence_fingerprint 的画像（同机制）
  const profile = sql.json({ normalized: { genrePrimary: "Casual", mechanics: ["Merge", "Collection"] } } as never);
  for (const fp of [`fp-a1-${T}`, `fp-a2-${T}`, `fp-a3-${T}`]) {
    await sql`INSERT INTO game_watch_assessments (game_id, evidence_fingerprint, profile, research_score, prompt_version)
      VALUES (${entityOf(gameA)}, ${fp}, ${profile}, 60, '1')`;
  }
  await sql`INSERT INTO game_watch_assessments (game_id, evidence_fingerprint, profile, research_score, prompt_version)
    VALUES (${entityOf(gameB)}, ${"fp-b-" + T}, ${profile}, 55, '1')`;
  await sql`INSERT INTO game_watch_assessments (game_id, evidence_fingerprint, profile, research_score, prompt_version)
    VALUES (${entityOf(gameC)}, ${"fp-c-" + T}, ${profile}, 50, '1')`;

  await computeTrends();
  const [row] = await sql<{ game_count: number; sample_game_ids: number[] }[]>`
    SELECT game_count, sample_game_ids FROM genre_trend_snapshots
    WHERE mechanics_key = 'Collection+Merge' AND algorithm_version = 2 AND computed_at::date = current_date LIMIT 1`;
  assert.equal(row!.game_count, 3, "3 款独立游戏（A 的 3 个版本只算 1）");
  assert.equal(new Set(row!.sample_game_ids).size, 3, "sample ids 无重复");
});

test("画像版本更替后机制变化：趋势采用最新画像的机制", async () => {
  const gameD = await addGame("Rev Game");
  await seedGameEntities();
  const [entity] = await sql<{ game_id: number }[]>`SELECT game_id FROM game_entity_platforms WHERE platform_game_id = ${gameD}`;
  // 旧画像：Puzzle/Physics（2 天前）；新画像（最新）：Casual/Merge
  await sql`INSERT INTO game_watch_assessments (game_id, evidence_fingerprint, profile, prompt_version, created_at)
    VALUES (${entity!.game_id}, ${"rev-old-" + T}, ${sql.json({ normalized: { genrePrimary: "Puzzle", mechanics: ["Physics"] } } as never)}, '1', now() - interval '2 days')`;
  await sql`INSERT INTO game_watch_assessments (game_id, evidence_fingerprint, profile, prompt_version, created_at)
    VALUES (${entity!.game_id}, ${"rev-new-" + T}, ${sql.json({ normalized: { genrePrimary: "Casual", mechanics: ["Merge"] } } as never)}, '1', now())`;

  await computeTrends();
  const mergeRows = await sql<{ sample_game_ids: number[] }[]>`
    SELECT sample_game_ids FROM genre_trend_snapshots WHERE mechanics_key = 'Merge' AND algorithm_version = 2 AND computed_at::date = current_date`;
  assert.ok(mergeRows.some(r => r.sample_game_ids.includes(entity!.game_id)), "最新机制参与聚合");
  const physicsRows = await sql<{ sample_game_ids: number[] }[]>`
    SELECT sample_game_ids FROM genre_trend_snapshots WHERE mechanics_key = 'Physics' AND algorithm_version = 2 AND computed_at::date = current_date`;
  for (const p of physicsRows) {
    assert.ok(!p.sample_game_ids.includes(entity!.game_id), "旧版本机制不再计入");
  }
});
