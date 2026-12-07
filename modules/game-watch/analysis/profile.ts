// AI 玩法画像与开发可行性（Batch 3A + 3B，合并单次调用省一半费用）。
// 幂等：evidence_fingerprint + prompt_version 相同不重复分析（paidRequest 回执 + 表内查重双保险）。
// 证据校验：AI 的 evidence 引文必须命中证据包原文；品类/机制经词表归一化，映射不到的 pending。
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { sql } from "@aihot/backend/db";
import { chatJson } from "@aihot/backend/providers/llm";
import { modelFor } from "@aihot/backend/editorial/models";
import { loadEvidencePack, type GameEvidencePack } from "./evidence.ts";
import { normalizeProfile, type NormalizedProfile } from "../taxonomy/normalize.ts";

export const PROFILE_PROMPT_VERSION = "1";

const EvidenceSchema = z.object({
  type: z.enum(["observed", "description", "inference"]),
  quote: z.string().max(300).optional(),
});

const AssessmentSchema = z.object({
  profile: z.object({
    genrePrimary: z.string().nullable(),
    genreSecondary: z.array(z.string().max(40)).max(4).nullable(),
    mechanics: z.array(z.string().max(40)).max(10).nullable(),
    gameplayLoop: z.object({ steps: z.array(z.string().max(40)).max(8).nullable(), confidence: z.enum(["observed", "description", "inference", "unknown"]) }),
    progression: z.array(z.string().max(40)).max(6).nullable(),
    monetization: z.array(z.string().max(40)).max(4).nullable(),
    visualStyle: z.array(z.string().max(40)).max(4).nullable(),
    controls: z.array(z.string().max(40)).max(4).nullable(),
    sessionType: z.enum(["short_session", "long_session", "continuous", "unknown"]),
    unknownFields: z.array(z.string().max(40)).max(12),
  }),
  feasibility: z.object({
    technicalComplexity: z.enum(["low", "medium", "high", "unknown"]),
    artRequirements: z.enum(["low", "medium", "high", "unknown"]),
    levelProduction: z.enum(["low", "medium", "high", "unknown"]),
    networkDependency: z.enum(["none", "light", "realtime", "unknown"]),
    replicationDifficulty: z.enum(["low", "medium", "high", "unknown"]),
    h5Suitability: z.enum(["low", "medium", "high", "unknown"]),
    mvpSuggestion: z.string().max(300).nullable(),
    risks: z.array(z.string().max(120)).max(5),
  }),
  mechanicEvidence: z.array(z.object({
    mechanic: z.string().max(40),
    evidence: z.array(EvidenceSchema).max(3),
  })).max(10),
});

export type Assessment = z.infer<typeof AssessmentSchema>;

let systemPrompt: string | null = null;
async function system(): Promise<string> {
  if (!systemPrompt) {
    systemPrompt = await readFile(path.join(import.meta.dirname, "prompts", "game-profile.md"), "utf8");
  }
  return systemPrompt;
}

function evidenceUser(pack: GameEvidencePack): string {
  return JSON.stringify({ 游戏: pack.canonicalName, 平台资料: pack.platformGames, 新闻证据: pack.newsClaims });
}

/** 证据校验（确定性）：AI 的 evidence quote 必须命中证据包原文。 */
export function validateQuotes(pack: GameEvidencePack, assessment: Assessment): { valid: boolean; rejected: string[] } {
  const hay = normalizeHay([
    pack.canonicalName,
    ...pack.platformGames.flatMap(p => [p.name, ...p.boardTitles]),
    ...pack.newsClaims.flatMap(n => [n.factTitle, ...n.quotes]),
  ]);
  const rejected: string[] = [];
  for (const m of assessment.mechanicEvidence) {
    for (const e of m.evidence) {
      if (e.quote && !hay.includes(normalizeHay([e.quote])[0]!)) rejected.push(`${m.mechanic}: ${e.quote.slice(0, 40)}`);
    }
  }
  return { valid: rejected.length === 0, rejected };
}

function normalizeHay(parts: string[]): string[] {
  return parts.map(p => p.toLowerCase().replace(/\s+/g, " ").trim());
}

export interface AnalyzeResult {
  gameId: number;
  status: "analyzed" | "skipped-unchanged" | "no-evidence";
  researchScore: number | null;
  developerValueScore: number | null;
}

/** 可行性 → developer value 分（0-100，确定性映射：low/none 优，unknown 不参与）。 */
export function feasibilityScore(f: Assessment["feasibility"]): number | null {
  const map = (v: string, good: string, mid: string): number | null => v === good ? 100 : v === mid ? 60 : v === "unknown" ? null : 20;
  const parts: Array<[number, number]> = [];
  const tech = map(f.technicalComplexity, "low", "medium"); if (tech !== null) parts.push([tech, 0.25]);
  const art = map(f.artRequirements, "low", "medium"); if (art !== null) parts.push([art, 0.2]);
  const level = map(f.levelProduction, "low", "medium"); if (level !== null) parts.push([level, 0.15]);
  const net = map(f.networkDependency, "none", "light"); if (net !== null) parts.push([net, 0.15]);
  const repl = map(f.replicationDifficulty, "low", "medium"); if (repl !== null) parts.push([repl, 0.15]);
  const h5 = map(f.h5Suitability, "high", "medium"); if (h5 !== null) parts.push([h5, 0.1]);
  if (parts.length === 0) return null;
  const w = parts.reduce((a, [, weight]) => a + weight, 0);
  return Math.round(parts.reduce((a, [s, weight]) => a + s * weight, 0) / w);
}

/** 画像研究分（0-100，确定性：证据充实的机制 + 循环置信度）。
 * 4.1 约束：全部证据都是 inference 级（仅名称/上下文推测）时封顶 60——
 * 没有实际游戏内容或官方描述佐证，不得产生高可信度研究分。 */
export function profileResearchScore(a: Assessment, normalized: NormalizedProfile): number | null {
  const evidencedMechanics = a.mechanicEvidence.filter(m => m.evidence.length > 0).length;
  if (evidencedMechanics === 0 && normalized.mechanics.length === 0) return null;
  const loopConfidence = { observed: 100, description: 80, inference: 60, unknown: 0 }[a.profile.gameplayLoop.confidence];
  const breadth = Math.min(100, evidencedMechanics * 25 + normalized.mechanics.length * 10);
  const raw = Math.round(0.6 * breadth + 0.4 * loopConfidence);
  const allInference = a.mechanicEvidence.every(m => m.evidence.every(e => e.type === "inference"));
  return allInference ? Math.min(raw, 60) : raw;
}

/** 分析一个游戏：证据包 → AI → 校验 → 归一化 → 入库 game_watch_assessments。 */
export async function analyzeGame(gameId: number): Promise<AnalyzeResult> {
  const pack = await loadEvidencePack(gameId);
  if (!pack) return { gameId, status: "no-evidence", researchScore: null, developerValueScore: null };

  // 幂等：相同证据 + 相同 prompt 版本已分析过 → 跳过（不重复付费）
  const [existing] = await sql<{ id: number }[]>`
    SELECT id FROM game_watch_assessments
    WHERE game_id = ${gameId} AND evidence_fingerprint = ${pack.fingerprint} AND prompt_version = ${PROFILE_PROMPT_VERSION}`;
  if (existing) return { gameId, status: "skipped-unchanged", researchScore: null, developerValueScore: null };

  const model = await modelFor("game-watch-profile");
  const res = await chatJson({
    model, purpose: "game_watch_profile", subject: `game:${gameId}`,
    promptVersion: PROFILE_PROMPT_VERSION, system: await system(), user: evidenceUser(pack),
    schema: AssessmentSchema, temperature: 0, maxTokens: 2000,
  });
  const assessment = res.data;
  const { valid, rejected } = validateQuotes(pack, assessment);
  const normalized = normalizeProfile({
    genrePrimary: assessment.profile.genrePrimary,
    genreSecondary: assessment.profile.genreSecondary,
    mechanics: assessment.profile.mechanics,
  });

  const research = profileResearchScore(assessment, normalized);
  const developerValue = feasibilityScore(assessment.feasibility);

  await sql`
    INSERT INTO game_watch_assessments (game_id, evidence_fingerprint, profile, research_score, developer_value_score, reasons, evidence, confidence, model, prompt_version)
    VALUES (${gameId}, ${pack.fingerprint},
            ${sql.json({ raw: assessment.profile, normalized } as never)},
            ${research}, ${developerValue},
            ${sql.json({ mvpSuggestion: assessment.feasibility.mvpSuggestion, risks: assessment.feasibility.risks } as never)},
            ${sql.json({ mechanicEvidence: assessment.mechanicEvidence, feasibility: assessment.feasibility, quoteValidation: valid ? "passed" : "rejected", rejectedQuotes: rejected } as never)},
            ${valid ? 0.8 : 0.4},
            ${res.model}, ${PROFILE_PROMPT_VERSION})
    ON CONFLICT (game_id, evidence_fingerprint, prompt_version) DO NOTHING`;
  return { gameId, status: "analyzed", researchScore: research, developerValueScore: developerValue };
}

/** 每日分析入口：所有有市场信号或新闻证据、且证据未分析过的游戏。 */
export async function analyzeDueGames(): Promise<{ analyzed: number; skipped: number; results: AnalyzeResult[] }> {
  const due = await sql<{ game_id: number }[]>`
    SELECT i.game_id FROM game_watch_items i
    JOIN game_watch_scores s ON s.game_id = i.game_id AND s.algorithm_version = 1
      AND (s.market_score IS NOT NULL OR s.evidence_count > 0)
    WHERE NOT EXISTS (
      SELECT 1 FROM game_watch_assessments a
      WHERE a.game_id = i.game_id AND a.prompt_version = ${PROFILE_PROMPT_VERSION}
        AND a.evidence_fingerprint = (SELECT evidence_fingerprint FROM game_watch_assessments WHERE game_id = i.game_id ORDER BY created_at DESC LIMIT 1))
    ORDER BY i.game_id LIMIT 30`;
  let analyzed = 0;
  let skipped = 0;
  const results: AnalyzeResult[] = [];
  for (const { game_id } of due) {
    const r = await analyzeGame(game_id);
    results.push(r);
    if (r.status === "analyzed") analyzed += 1; else skipped += 1;
  }
  return { analyzed, skipped, results };
}
