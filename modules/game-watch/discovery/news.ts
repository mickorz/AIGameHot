// Batch 1b：新闻渠道的候选发现。以已归组的 facts 为中心（设计文档 §3.2）：
// 增量扫描（fact id 水位，存 settings）→ 预筛（游戏相关？）→ AI 提取（事件类型/游戏实体/claims 带原文引用）
// → 实体匹配 → game_watch_news_links 证据关联。
// 独立来源计数读 story_signals.participant_key（引擎已折叠加同源转载）。
import { z } from "zod";
import { sql } from "@aihot/backend/db";
import { chatJson } from "@aihot/backend/providers/llm";
import { modelFor } from "@aihot/backend/editorial/models";
import { normalizeName, seedGameEntities } from "../entities.ts";

const PREFILTER_VERSION = "1";
const EXTRACT_VERSION = "1";
const WATERMARK_KEY = "game-watch.news-scan-watermark";

export interface NewsDiscoverySummary {
  scanned: number;
  /** 预筛判定游戏相关、进入提取的条数。 */
  relevant: number;
  /** 产出的证据关联（news links）条数。 */
  links: number;
  /** 新建/升级的关注条目数。 */
  items: number;
}

const PrefilterSchema = z.object({ relevant: z.boolean(), reason: z.string().max(60) });
const ExtractSchema = z.object({
  eventType: z.enum(["game_launch", "breakout_case", "gameplay_innovation", "platform_distribution", "monetization", "publisher_activity", "studio_activity", "technology"]),
  game: z.object({ name: z.string(), aliases: z.array(z.string()).max(8), developer: z.string().nullable(), platforms: z.array(z.string()).max(6) }),
  claims: z.array(z.object({ type: z.string().max(40), value: z.string().max(200), evidence: z.string().max(600) })).max(8),
  interpretation: z.string().max(600).nullable(),
});

const PREFILTER_SYSTEM = `你是 H5 游戏生态热点站的游戏事实筛选器。输入是一条已归组的新闻事实（标题与主谓宾三元组）。
判断它是否指向"一款具体游戏"的事件：新游戏发布/上线、某游戏爆发/上榜、某游戏玩法创新、某游戏的分发/变现/发行动态。
纯公司经营、引擎版本、融资并购（不点名具体游戏）、政策法规 = 不相关。
只输出 JSON：{"relevant": true/false, "reason": "20字内依据"}`;

function prefilterUser(fact: { title: string; subject: string | null; action: string | null; object: string | null }): string {
  return JSON.stringify({ title: fact.title, subject: fact.subject, action: fact.action, object: fact.object });
}

const EXTRACT_SYSTEM = `你是 H5 游戏生态站的证据提取器。输入是一条新闻事实，输出游戏事件结构。
硬性规则：
1. claims 的 evidence 必须逐字来自输入的原文（标题或三元组里的文字），禁止改写与拼接；找不到原文引用的判断放进 interpretation，不放进 claims。
2. 游戏名用事实中出现的原文名称；不知道就给空字符串。
3. 区分事实/推断/未知：claims 只放原文声明的；推断放 interpretation；原文没有的信息不编造。`;

function extractUser(fact: { title: string; subject: string | null; action: string | null; object: string | null }): string {
  return JSON.stringify({ 标题: fact.title, 主体: fact.subject, 动作: fact.action, 对象: fact.object });
}

/** 读水位（上次处理到的 fact id，含跳过）。 */
async function watermark(): Promise<number> {
  const [row] = await sql<{ value: { factId?: number } }[]>`SELECT value FROM settings WHERE key = ${WATERMARK_KEY}`;
  return Number(row?.value?.factId ?? 0);
}

async function setWatermark(factId: number): Promise<void> {
  await sql`INSERT INTO settings (key, value, updated_by) VALUES (${WATERMARK_KEY}, ${sql.json({ factId } as never)}, 'game-watch')
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
}

/** 验证 claims 的 evidence 是否命中 fact 原文（确定性规则，不由模型自评 verified）。 */
export function verifiedClaims(fact: { title: string; subject: string | null; action: string | null; object: string | null }, claims: Array<{ evidence: string }>): boolean {
  const hay = normalizeName([fact.title, fact.subject, fact.action, fact.object].filter(Boolean).join(" "));
  return claims.length > 0 && claims.every(c => c.evidence.length > 0 && hay.includes(normalizeName(c.evidence).slice(0, 40)));
}

/** 实体匹配：名称（归一化）命中已确认别名 → 关联；命中多个或无命中 → 候选实体（待人工）。 */
async function linkGameToEntities(gameName: string, factId: number, storyId: number | null, eventType: string, claims: Array<{ evidence: string }>): Promise<{ gameIds: number[]; candidateEntityCreated: boolean }> {
  const norm = normalizeName(gameName);
  if (!norm) return { gameIds: [], candidateEntityCreated: false };
  const hits = await sql<{ id: number }[]>`
    SELECT DISTINCT ge.id FROM game_entities ge JOIN game_entity_aliases a ON a.game_id = ge.id WHERE a.alias = ${norm}`;
  if (hits.length === 1) {
    const gameId = hits[0]!.id;
    const verified = verifiedClaims({ title: "", subject: null, action: null, object: null } as never, claims); // verified 在调用方重算
    void verified;
    await sql`INSERT INTO game_watch_news_links (game_id, fact_id, story_id, event_type, confidence, verified)
      VALUES (${gameId}, ${factId}, ${storyId}, ${eventType}, 0.8, false)
      ON CONFLICT (fact_id, game_id) DO NOTHING`;
    return { gameIds: [gameId], candidateEntityCreated: false };
  }
  if (hits.length > 1) return { gameIds: [], candidateEntityCreated: false }; // 歧义：不关联，留人工
  // 无命中：创建候选实体 + 0.5 级证据关联（待人工确认——确认后升级为证据）
  const [entity] = await sql<{ id: number }[]>`INSERT INTO game_entities (canonical_name) VALUES (${gameName}) RETURNING id`;
  await sql`INSERT INTO game_entity_aliases (game_id, alias, source) VALUES (${entity!.id}, ${norm}, 'news') ON CONFLICT (game_id, alias) DO NOTHING`;
  await sql`INSERT INTO game_watch_news_links (game_id, fact_id, story_id, event_type, confidence, verified)
    VALUES (${entity!.id}, ${factId}, ${storyId}, ${eventType}, 0.5, false)
    ON CONFLICT (fact_id, game_id) DO NOTHING`;
  return { gameIds: [entity!.id], candidateEntityCreated: true };
}

/** 新闻发现主流程：水位增量扫描已归组的 facts。 */
export async function discoverFromNews(): Promise<NewsDiscoverySummary> {
  await seedGameEntities();
  const since = await watermark();
  // 只扫已归组进 story 的事实（设计契约：新闻发现以完成聚类的事实为中心）
  const facts = await sql<{ id: number; title: string; subject: string | null; action: string | null; object: string | null; story_id: number | null }[]>`
    SELECT id, title, subject, action, object, story_id FROM facts
    WHERE id > ${since} AND story_id IS NOT NULL ORDER BY id LIMIT 50`;
  const summary: NewsDiscoverySummary = { scanned: facts.length, relevant: 0, links: 0, items: 0 };
  if (facts.length === 0) return summary;

  for (const fact of facts) {
    try {
      // 预筛（幂等：purpose + subject(fact id) + promptVersion 相同不重复付费）
      const preModel = await modelFor("game-watch-prefilter");
      const pre = await chatJson({
        model: preModel, purpose: "game_watch_prefilter", subject: `fact:${fact.id}`,
        promptVersion: PREFILTER_VERSION, system: PREFILTER_SYSTEM, user: prefilterUser(fact),
        schema: PrefilterSchema, temperature: 0, maxTokens: 512,
      });
      if (!pre.data.relevant) continue;
      summary.relevant += 1;

      // 提取
      const exModel = await modelFor("game-watch-extract");
      const ex = await chatJson({
        model: exModel, purpose: "game_watch_extract", subject: `fact:${fact.id}`,
        promptVersion: EXTRACT_VERSION, system: EXTRACT_SYSTEM, user: extractUser(fact),
        schema: ExtractSchema, temperature: 0, maxTokens: 1500,
      });
      if (!ex.data.game.name) continue;

      const verified = verifiedClaims(fact, ex.data.claims);
      const { gameIds } = await linkGameToEntities(ex.data.game.name, fact.id, fact.story_id, ex.data.eventType, ex.data.claims);
      if (gameIds.length > 0) {
        if (verified) {
          // verified 只能由规则置真：命中的关联打上标记（候选级 0.5 的保持 false 直到人工确认）
          await sql`UPDATE game_watch_news_links SET verified = ${verified} WHERE fact_id = ${fact.id} AND confidence >= 0.8`;
        }
        summary.links += gameIds.length;
        // 关注条目：news 渠道发现
        for (const gameId of gameIds) {
          const [existing] = await sql<{ discovered_via: string }[]>`SELECT discovered_via FROM game_watch_items WHERE game_id = ${gameId}`;
          if (!existing) {
            await sql`INSERT INTO game_watch_items (game_id, status, discovered_via) VALUES (${gameId}, 'candidate', 'news')`;
            summary.items += 1;
          } else if (existing.discovered_via === "ranking") {
            await sql`UPDATE game_watch_items SET discovered_via = 'both', updated_at = now() WHERE game_id = ${gameId}`;
          }
        }
      }
    } finally {
      // 水位推进：无论跳过、失败（失败下轮重扫该条会因回执复用不重复付费）
      await setWatermark(fact.id);
    }
  }
  return summary;
}

/** 一个故事的独立来源参与者数（复用引擎的 participant 折叠）。 */
export async function independentSources(storyId: number): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    SELECT count(DISTINCT participant_key) AS n FROM story_signals WHERE story_id = ${storyId}`;
  return Number(row?.n ?? 0);
}
