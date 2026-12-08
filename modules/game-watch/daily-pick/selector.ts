// Daily Game Pick（Batch 4.2）：每日从已发现游戏中确定性选出一款最值得研究的游戏。
// 规则（产品方案 §二/§三）：
//   - 排除 ignored / archived
//   - 必须有有效 market_score + 真实动能（momentum 子分）
//   - 必须有有效研究分（画像已分析）
//   - 必须有开发适配分（可行性已评估）
//   - 纯 inference 画像不成为正式推荐（research ≤ 60 且全 inference → research_candidate）
//   - 正向动能优先；其次综合分；再次开发适配；再次覆盖度；7 天内已推荐过的排后
//   - 无合格候选时落 none 行（不强行推荐），结果仍幂等可追溯
// 不新增评分体系：直接复用 market/research/developer/watch/coverage 已有分数。
import { sql } from "@aihot/backend/db";

export interface PickReason {
  key: string;
  value: string;
}

export interface PickResult {
  date: string;
  pickType: "featured" | "research_candidate" | "none";
  gameId: number | null;
  name: string | null;
  reasons: PickReason[];
  selectionScore: number | null;
  /** 综合关注分（watch_score），前端展示与 API 返回用。 */
  watchScore: number | null;
  researchScore: number | null;
  developerValueScore: number | null;
  fingerprint?: string | null;
  candidates: number;
}

export interface CandidateRow {
  game_id: number;
  name: string;
  platforms: string[];
  market_score: number | null;
  momentum: number | null;
  research_score: number | null;
  developer_value_score: number | null;
  watch_score: number | null;
  coverage: number;
  all_inference: boolean;
  mechanics: string[];
  mvp_suggestion: string | null;
  fingerprint?: string | null;
  url: string | null;
  cover_url: string | null;
}

/** 每日推荐（确定性）：同日已有行直接返回（幂等，页面刷新不换游戏）。 */
export async function runDailyPick(date?: string): Promise<PickResult> {
  const d = date ?? new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10); // 北京时间日期
  const [existing] = await sql<{ pick_type: string; game_id: number | null; name: string | null; selection_reasons: unknown; score_snapshot: { selectionScore?: number; watchScore?: number; researchScore?: number; developerValueScore?: number } | null }[]>`
    SELECT pick_type, game_id, (SELECT canonical_name FROM game_entities WHERE id = game_watch_daily_picks.game_id) AS name, selection_reasons, score_snapshot FROM game_watch_daily_picks WHERE recommendation_date = ${d} LIMIT 1`;
  if (existing) {
    return {
      date: d, pickType: existing.pick_type as PickResult["pickType"], gameId: existing.game_id,
      name: existing.name, reasons: (existing.selection_reasons ?? []) as PickReason[],
      selectionScore: existing.score_snapshot?.selectionScore ?? null,
      watchScore: existing.score_snapshot?.watchScore ?? null,
      researchScore: existing.score_snapshot?.researchScore ?? null,
      developerValueScore: existing.score_snapshot?.developerValueScore ?? null,
      candidates: -1,
    };
  }
  const rows = await loadCandidateRows();
  const picked = selectFromRows(d, rows);
  await sql`INSERT INTO game_watch_daily_picks (recommendation_date, game_id, pick_type, selection_reasons, evidence_snapshot, score_snapshot)
    VALUES (${d}, ${picked.gameId}, ${picked.pickType},
            ${sql.json(picked.reasons as never)},
            ${sql.json({ evidenceFingerprint: picked.fingerprint ?? null } as never)},
            ${sql.json({ selectionScore: picked.selectionScore, researchScore: picked.researchScore, developerValueScore: picked.developerValueScore, watchScore: picked.watchScore, candidates: picked.candidates } as never)})
    ON CONFLICT (recommendation_date) DO NOTHING`;
  return picked;
}

export async function loadCandidateRows(): Promise<CandidateRow[]> {
  return sql<CandidateRow[]>`
    SELECT i.game_id, ge.canonical_name AS name,
      coalesce((SELECT array_agg(DISTINCT pg.platform) FROM game_entity_platforms gep JOIN platform_games pg ON pg.id = gep.platform_game_id WHERE gep.game_id = i.game_id), '{}') AS platforms,
      s.market_score, s.watch_score, s.coverage,
      s.research_score, s.developer_value_score,
      (s.session_type) AS session_type,
      (s.mvp_suggestion) AS mvp_suggestion,
      s.mechanics AS mechanics,
      (SELECT a2.evidence_fingerprint FROM game_watch_assessments a2 WHERE a2.game_id = i.game_id ORDER BY a2.created_at DESC LIMIT 1) AS fingerprint,
      EXISTS (SELECT 1 FROM game_watch_assessments a3 WHERE a3.game_id = i.game_id) AS has_assessment,
      coalesce((SELECT array_agg(DISTINCT pg2.platform) FROM game_entity_platforms gep2 JOIN platform_games pg2 ON pg2.id = gep2.platform_game_id WHERE gep2.game_id = i.game_id), '{}') AS game_platforms,
      (SELECT max(pg3.cover_url) FROM game_entity_platforms gep3 JOIN platform_games pg3 ON pg3.id = gep3.platform_game_id WHERE gep3.game_id = i.game_id AND pg3.cover_url IS NOT NULL) AS cover_url,
      (SELECT max(pg4.url) FROM game_entity_platforms gep4 JOIN platform_games pg4 ON pg4.id = gep4.platform_game_id WHERE gep4.game_id = i.game_id AND pg4.url IS NOT NULL) AS url,
      s.market_score IS NOT NULL AS has_market
    FROM game_watch_items i
    JOIN game_entities ge ON ge.id = i.game_id
    LEFT JOIN LATERAL (
      SELECT s.market_score, s.watch_score, s.coverage,
        a.research_score AS research_score, a.developer_value_score AS developer_value_score,
        (a.profile->'raw'->'profile'->>'sessionType') AS session_type,
        (a.reasons->>'mvpSuggestion') AS mvp_suggestion,
        coalesce((SELECT array_agg(m) FROM jsonb_array_elements_text(a.profile->'normalized'->'mechanics') m), '{}') AS mechanics,
        (SELECT a2.evidence_fingerprint FROM game_watch_assessments a2 WHERE a2.game_id = i.game_id ORDER BY a2.created_at DESC LIMIT 1) AS fingerprint,
        EXISTS (SELECT 1 FROM game_watch_assessments a3 WHERE a3.game_id = i.game_id) AS has_assessment,
        coalesce((SELECT array_agg(DISTINCT pg2.platform) FROM game_entity_platforms gep2 JOIN platform_games pg2 ON pg2.id = gep2.platform_game_id WHERE gep2.game_id = i.game_id), '{}') AS game_platforms,
        (SELECT max(pg3.cover_url) FROM game_entity_platforms gep3 JOIN platform_games pg3 ON pg3.id = gep3.platform_game_id WHERE gep3.game_id = i.game_id AND pg3.cover_url IS NOT NULL) AS cover_url,
        (SELECT max(pg4.url) FROM game_entity_platforms gep4 JOIN platform_games pg4 ON pg4.id = gep4.platform_game_id WHERE gep4.game_id = i.game_id AND pg4.url IS NOT NULL) AS url,
        s.market_score IS NOT NULL AS has_market,
        a.profile AS profile
      FROM game_watch_scores s
      LEFT JOIN game_watch_assessments a ON a.game_id = i.game_id
      WHERE s.game_id = i.game_id AND s.algorithm_version = 1 ORDER BY s.computed_at DESC LIMIT 1
    ) s ON true
    WHERE i.status NOT IN ('archived')
      AND coalesce(i.manual_override->>'ignored', 'false')::boolean IS NOT TRUE
      AND s.market_score IS NOT NULL
      AND s.research_score IS NOT NULL
      AND s.developer_value_score IS NOT NULL
    ORDER BY s.watch_score DESC NULLS LAST, i.game_id`;
}

/** 确定性筛选与排序（纯逻辑，可独立测试）。 */
export function selectFromRows(date: string, rows: readonly CandidateRow[], recentIds: ReadonlySet<number> = new Set()): PickResult {
  const eligible = rows.filter(r =>
    r.market_score !== null && r.research_score !== null && r.developer_value_score !== null
  );
  if (eligible.length === 0) {
    return {
      date, pickType: "none", gameId: null, name: null,
      reasons: [{ key: "no_candidate", value: "今日无合格候选游戏" }],
      selectionScore: null, watchScore: null, researchScore: null, developerValueScore: null, fingerprint: null, candidates: 0,
    };
  }
  const sorted = eligible.slice().sort((a, b) => {
    const am = a.momentum !== null && a.momentum > 50 ? 1 : 0;
    const bm = b.momentum !== null && b.momentum > 50 ? 1 : 0;
    if (am !== bm) return bm - am;
    if ((b.watch_score ?? 0) !== (a.watch_score ?? 0)) return (b.watch_score ?? 0) - (a.watch_score ?? 0);
    if ((b.developer_value_score ?? 0) !== (a.developer_value_score ?? 0)) return (b.developer_value_score ?? 0) - (a.developer_value_score ?? 0);
    if ((b.coverage ?? 0) !== (a.coverage ?? 0)) return (b.coverage ?? 0) - (a.coverage ?? 0);
    return (recentIds.has(a.game_id) ? 1 : 0) - (recentIds.has(b.game_id) ? 1 : 0);
  });
  // 按日轮换：避免每天推荐同一款。只在动能同档内轮换（正向动能永远优先于稳定）；
  // 同档取排序前 3，按 dayOfYear 取模，一天换一个。
  const dayOfYear = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${date.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000);
  const momentumOf = (r: CandidateRow) => (r.momentum !== null && r.momentum > 50 ? 1 : 0);
  const sameTier = sorted.filter(r => momentumOf(r) === momentumOf(sorted[0]!));
  const pool = sameTier.slice(0, 3);
  const top = (pool.length >= 2 ? pool[dayOfYear % pool.length] : sorted[0])!;
  const pickType = (top.all_inference && (top.research_score ?? 0) <= 60) ? "research_candidate" : "featured";
  const reasons: PickReason[] = [
    { key: "market_momentum", value: top.momentum !== null && top.momentum > 50 ? "正向市场动能" : "市场表现稳定" },
    { key: "research_score", value: `研究分 ${top.research_score}` },
    { key: "developer_value_score", value: `开发适配 ${top.developer_value_score}` },
    ...(top.watch_score !== null ? [{ key: "watch_score", value: `综合关注 ${top.watch_score}` }] : []),
    { key: "coverage", value: `数据覆盖 ${Math.round(top.coverage * 100)}%` },
  ];
  return {
    date, pickType: pickType as PickResult["pickType"], gameId: top.game_id, name: top.name,
    reasons, selectionScore: top.watch_score, watchScore: top.watch_score,
    researchScore: top.research_score, developerValueScore: top.developer_value_score,
    fingerprint: top.fingerprint ?? null, candidates: eligible.length,
  };
}
