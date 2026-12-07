// 游戏实体解析（Batch 0）：平台游戏 → 跨平台统一实体的种子匹配与人工消歧。
// 匹配语义（设计文档 §2.2）：
//   1.0 platform —— 引发实体创建的那个平台游戏（同平台身份天然确定）
//   0.8 alias   —— 人工确认过的别名（source='manual'）精确命中
//   0.5 name    —— 同名候选：不产生证据，进待确认队列，人工裁决
// 同名歧义（一个名字命中多个实体）不自动映射，留待人工。
import { sql } from "@aihot/backend/db";

export interface ResolveSummary {
  /** 新建实体数。 */
  entities: number;
  /** 新建映射总数（含候选）。 */
  mappings: number;
  /** 其中候选级（0.5 name）映射数。 */
  candidates: number;
  /** 因同名歧义被跳过的平台游戏数。 */
  ambiguous: number;
}

/** 名称归一化：小写、压缩空白——别名与匹配的统一口径。 */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

interface PlatformGameRow {
  id: number;
  platform: string;
  name: string;
}

/** 该归一化名称命中的实体（一个或多个）。 */
async function entitiesByAlias(alias: string): Promise<number[]> {
  const rows = await sql<{ id: number }[]>`
    SELECT DISTINCT ge.id FROM game_entities ge
    JOIN game_entity_aliases a ON a.game_id = ge.id
    WHERE a.alias = ${alias}`;
  return rows.map(r => r.id);
}

/**
 * 实体种子：给所有无映射的平台游戏建实体/映射。幂等——已映射的跳过。
 * 规则：名称归一化分组；无命中 → 建实体 + 首个 confirmed 映射 + seed 别名；
 * 恰好一个命中 → 候选映射（0.5 name）；多个命中 → 歧义跳过（人工裁决）。
 */
export async function seedGameEntities(): Promise<ResolveSummary> {
  const unmapped = await sql<PlatformGameRow[]>`
    SELECT pg.id, pg.platform, pg.name FROM platform_games pg
    WHERE NOT EXISTS (SELECT 1 FROM game_entity_platforms gep WHERE gep.platform_game_id = pg.id)
    ORDER BY pg.id`;
  const summary: ResolveSummary = { entities: 0, mappings: 0, candidates: 0, ambiguous: 0 };
  if (unmapped.length === 0) return summary;

  // 归一化名称 → 平台游戏组（保持入库顺序：组内首个成为引发创建的游戏）
  const groups = new Map<string, PlatformGameRow[]>();
  for (const row of unmapped) {
    const key = normalizeName(row.name);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  for (const [norm, rows] of groups) {
    const hits = await entitiesByAlias(norm);
    let gameId: number;
    let founder = rows[0]!;
    if (hits.length === 0) {
      const [entity] = await sql<{ id: number }[]>`
        INSERT INTO game_entities (canonical_name) VALUES (${rows[0]!.name}) RETURNING id`;
      gameId = entity!.id;
      summary.entities += 1;
      await sql`INSERT INTO game_entity_aliases (game_id, alias, source) VALUES (${gameId}, ${norm}, 'seed')
        ON CONFLICT (game_id, alias) DO NOTHING`;
    } else if (hits.length === 1) {
      gameId = hits[0]!;
      founder = rows[0]!;
      // 全组都是候选映射（含组内首个）：同名命中已有实体
      for (const row of rows) {
        await sql`INSERT INTO game_entity_platforms (game_id, platform_game_id, confidence, match_method)
          VALUES (${gameId}, ${row.id}, 0.5, 'name') ON CONFLICT (platform_game_id) DO NOTHING`;
        summary.mappings += 1;
        summary.candidates += 1;
      }
      continue;
    } else {
      // 同名命中多个实体：歧义，不自动映射
      summary.ambiguous += rows.length;
      continue;
    }
    // 新建实体：首个映射 confirmed 1.0（platform），其余同组（跨平台同名）候选 0.5（name）
    for (const row of rows) {
      const isFounder = row.id === founder.id;
      await sql`INSERT INTO game_entity_platforms (game_id, platform_game_id, confidence, match_method)
        VALUES (${gameId}, ${row.id}, ${isFounder ? 1.0 : 0.5}, ${isFounder ? "platform" : "name"})
        ON CONFLICT (platform_game_id) DO NOTHING`;
      summary.mappings += 1;
      if (!isFounder) summary.candidates += 1;
    }
  }
  return summary;
}

/**
 * 人工裁决一条候选映射。confirm：升为 1.0 manual 并把该平台名加为人工别名；
 * reject：删除候选映射，给该平台游戏建独立实体（confirmed 1.0 platform + 自身 seed 别名），
 * 之后种子任务不再把它并回（它已映射）。
 */
export async function resolveMapping(platformGameId: number, decision: "confirm" | "reject", confirmedBy = "human"): Promise<{ gameId: number }> {
  const [mapping] = await sql<{ id: number; game_id: number; confidence: number }[]>`
    SELECT id, game_id, confidence FROM game_entity_platforms WHERE platform_game_id = ${platformGameId}`;
  if (!mapping) throw new Error(`no mapping for platform game ${platformGameId}`);

  if (decision === "confirm") {
    await sql`UPDATE game_entity_platforms SET confidence = 1.0, match_method = 'manual', confirmed_by = ${confirmedBy}
      WHERE id = ${mapping.id}`;
    const [game] = await sql<{ name: string }[]>`
      SELECT name FROM platform_games WHERE id = ${platformGameId}`;
    const alias = normalizeName(game?.name ?? "");
    if (alias) {
      await sql`INSERT INTO game_entity_aliases (game_id, alias, source) VALUES (${mapping.game_id}, ${alias}, 'manual')
        ON CONFLICT (game_id, alias) DO UPDATE SET source = 'manual'`;
    }
    return { gameId: mapping.game_id };
  }

  // reject：拆开——该平台游戏获得自己的实体
  await sql`DELETE FROM game_entity_platforms WHERE id = ${mapping.id}`;
  const [game] = await sql<{ name: string }[]>`SELECT name FROM platform_games WHERE id = ${platformGameId}`;
  const [entity] = await sql<{ id: number }[]>`
    INSERT INTO game_entities (canonical_name) VALUES (${game?.name ?? String(platformGameId)}) RETURNING id`;
  const gameId = entity!.id;
  await sql`INSERT INTO game_entity_platforms (game_id, platform_game_id, confidence, match_method, confirmed_by)
    VALUES (${gameId}, ${platformGameId}, 1.0, 'platform', ${confirmedBy})`;
  const alias = normalizeName(game?.name ?? "");
  if (alias) {
    await sql`INSERT INTO game_entity_aliases (game_id, alias, source) VALUES (${gameId}, ${alias}, 'seed')
      ON CONFLICT (game_id, alias) DO NOTHING`;
  }
  return { gameId };
}

/** 待人工确认的候选映射（confidence < 1.0），按名称分组给消歧工作台用。 */
export async function pendingMappings(): Promise<Array<{ platformGameId: number; platform: string; name: string; gameId: number; canonicalName: string; confidence: number; matchMethod: string }>> {
  return sql`
    SELECT gep.platform_game_id AS "platformGameId", pg.platform, pg.name,
           gep.game_id AS "gameId", ge.canonical_name AS "canonicalName",
           gep.confidence, gep.match_method AS "matchMethod"
    FROM game_entity_platforms gep
    JOIN platform_games pg ON pg.id = gep.platform_game_id
    JOIN game_entities ge ON ge.id = gep.game_id
    WHERE gep.confidence < 1.0 ORDER BY pg.platform, pg.name`;
}
