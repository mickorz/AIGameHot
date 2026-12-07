// /api/v1/watch 数据装配（Batch 4B）：「本周最值得关注方向」+ 游戏研究卡片 + 玩法趋势。
// 方向推荐（确定性，无 AI）：
//   优先趋势级（cross_platform/emerging 组合，增长游戏数排序）；
//   趋势数据不足时降级为游戏级（market + developer 有效的游戏），如实标注「单游戏信号」。
import { sql } from "@aihot/backend/db";
import { TREND_ALGORITHM_VERSION } from "./trends/aggregate.ts";
import { ALGORITHM_VERSION } from "./scoring/score.ts";

export interface DirectionCard {
  kind: "trend" | "single-game";
  title: string;
  /** 趋势：机制组合；游戏：主要机制。 */
  mechanics: string[];
  genre: string | null;
  /** 证明该方向的游戏（趋势=组合内市场有效游戏；游戏级=该游戏）。 */
  games: Array<{ name: string; platform: string; watchScore: number | null; marketScore: number | null; devScore: number | null }>;
  marketValidGames: number;
  growingGames: number;
  platforms: number;
  /** 小团队 MVP 建议（取组合内 dev 分最高游戏的画像）。 */
  mvpSuggestion: string | null;
  note: string;
}

export interface GameCard {
  gameId: number;
  name: string;
  cover: string | null;
  url: string | null;
  status: string;
  pinned: boolean;
  watchScore: number | null;
  coverage: number;
  marketScore: number | null;
  researchScore: number | null;
  devScore: number | null;
  genre: string | null;
  mechanics: string[];
  sessionType: string | null;
  mvpSuggestion: string | null;
  risks: string[];
  platforms: string[];
}

export interface TrendRowView {
  genreKey: string;
  mechanicsKey: string;
  gameCount: number;
  marketValidGameCount: number;
  growingGameCount: number;
  platformCount: number;
  heat7d: number | null;
  trendStatus: string;
}

export interface WatchPageData {
  generatedAt: string;
  dailyRecommendation: {
    date: string;
    pickType: "featured" | "research_candidate" | "none";
    gameId: number | null;
    name: string | null;
    cover: string | null;
    url: string | null;
    platform: string | null;
    marketScore: number | null;
    researchScore: number | null;
    devScore: number | null;
    watchScore: number | null;
    reasons: Array<{ key: string; value: string }>;
    mechanics: string[];
    mvpSuggestion: string | null;
  } | null;
  stats: { games: number; featured: number; watching: number; trendRows: number };
  directions: DirectionCard[];
  games: GameCard[];
  trends: TrendRowView[];
}

interface GameRow {
  game_id: number; canonical_name: string; status: string; manual_override: { pinned?: boolean } | null;
  watch_score: number | null; coverage: number; market_score: number | null; research_score: number | null; developer_value_score: number | null;
  genre: string | null; mechanics: string[]; session_type: string | null; mvp_suggestion: string | null; risks: string[];
  platforms: string[]; cover: string | null; url: string | null;
}

async function loadGameRows(): Promise<GameRow[]> {
  return sql<GameRow[]>`
    SELECT i.game_id, ge.canonical_name, i.status, i.manual_override,
      s.watch_score, s.coverage, s.market_score, s.research_score, s.developer_value_score,
      (a.profile->'normalized'->>'genrePrimary') AS genre,
      coalesce((SELECT array_agg(m) FROM jsonb_array_elements_text(a.profile->'normalized'->'mechanics') m), '{}') AS mechanics,
      (a.profile->'raw'->'profile'->>'sessionType') AS session_type,
      (a.reasons->>'mvpSuggestion') AS mvp_suggestion,
      coalesce((SELECT array_agg(r) FROM jsonb_array_elements_text(a.reasons->'risks') r), '{}') AS risks,
      coalesce((SELECT array_agg(DISTINCT pg.platform) FROM game_entity_platforms gep JOIN platform_games pg ON pg.id = gep.platform_game_id WHERE gep.game_id = i.game_id), '{}') AS platforms,
      (SELECT pg2.cover_url FROM game_entity_platforms gep2 JOIN platform_games pg2 ON pg2.id = gep2.platform_game_id WHERE gep2.game_id = i.game_id AND pg2.cover_url IS NOT NULL LIMIT 1) AS cover,
      (SELECT pg3.url FROM game_entity_platforms gep3 JOIN platform_games pg3 ON pg3.id = gep3.platform_game_id WHERE gep3.game_id = i.game_id AND pg3.url IS NOT NULL LIMIT 1) AS url
    FROM game_watch_items i
    JOIN game_entities ge ON ge.id = i.game_id
    LEFT JOIN LATERAL (SELECT watch_score, coverage, market_score, research_score, developer_value_score FROM game_watch_scores
      WHERE game_id = i.game_id AND algorithm_version = ${ALGORITHM_VERSION} ORDER BY computed_at DESC LIMIT 1) s ON true
    LEFT JOIN LATERAL (SELECT profile, reasons FROM game_watch_assessments
      WHERE game_id = i.game_id ORDER BY created_at DESC LIMIT 1) a ON true
    ORDER BY i.status = 'featured' DESC, i.manual_override->>'pinned' DESC, s.watch_score DESC NULLS LAST, i.updated_at DESC
    LIMIT 120`;
}

/** 方向推荐：趋势级优先，不足降级游戏级（如实标注）。 */
async function loadDirections(games: GameRow[]): Promise<DirectionCard[]> {
  const trends = await sql<TrendRowView[]>`
    SELECT genre_key AS "genreKey", mechanics_key AS "mechanicsKey", game_count AS "gameCount",
      market_valid_game_count AS "marketValidGameCount", growing_game_count AS "growingGameCount",
      platform_count AS "platformCount", heat_7d AS "heat7d", trend_status AS "trendStatus"
    FROM genre_trend_snapshots WHERE algorithm_version = ${TREND_ALGORITHM_VERSION} AND computed_at::date = current_date
    ORDER BY growing_game_count DESC, market_valid_game_count DESC LIMIT 6`;
  const directions: DirectionCard[] = [];
  // 趋势级（emerging / cross_platform）
  for (const t of trends.filter(t => t.trendStatus === "emerging" || t.trendStatus === "cross_platform").slice(0, 3)) {
    const memberGames = await gamesForCombo(t.genreKey, t.mechanicsKey);
    directions.push(trendCard(t, memberGames));
  }
  // 不足 3 个方向：游戏级降级（market + dev 都有效的游戏，按 dev 分排序——适合小团队）
  if (directions.length < 3) {
    const single = games.filter(g => g.market_score !== null && g.developer_value_score !== null)
      .sort((a, b) => (b.developer_value_score ?? 0) - (a.developer_value_score ?? 0));
    for (const g of single.slice(0, 3 - directions.length)) {
      directions.push({
        kind: "single-game",
        title: g.canonical_name,
        mechanics: g.mechanics ?? [],
        genre: g.genre,
        games: [{ name: g.canonical_name, platform: g.platforms?.[0] ?? "", watchScore: g.watch_score, marketScore: g.market_score, devScore: g.developer_value_score }],
        marketValidGames: 1, growingGames: (g.market_score ?? 0) >= 60 ? 1 : 0, platforms: g.platforms?.length ?? 1,
        mvpSuggestion: g.mvp_suggestion ?? null,
        note: "单游戏信号：趋势验证中（组合内独立游戏不足 3 款，不构成品类趋势）",
      });
    }
  }
  return directions;
}

async function gamesForCombo(genreKey: string, mechanicsKey: string): Promise<GameRow[]> {
  const mechanics = mechanicsKey.split("+");
  const rows = await loadGameRows();
  return rows.filter(r => r.genre === genreKey && mechanics.every(m => (r.mechanics ?? []).includes(m)) && r.market_score !== null);
}

function trendCard(t: TrendRowView, members: GameRow[]): DirectionCard {
  const best = members.slice().sort((a, b) => (b.developer_value_score ?? -1) - (a.developer_value_score ?? -1))[0];
  return {
    kind: "trend",
    title: `${t.genreKey} × ${t.mechanicsKey}`,
    mechanics: t.mechanicsKey.split("+"),
    genre: t.genreKey,
    games: members.slice(0, 5).map(m => ({ name: m.canonical_name, platform: m.platforms?.[0] ?? "", watchScore: m.watch_score, marketScore: m.market_score, devScore: m.developer_value_score })),
    marketValidGames: t.marketValidGameCount, growingGames: t.growingGameCount, platforms: t.platformCount,
    mvpSuggestion: best?.mvp_suggestion ?? null,
    note: t.trendStatus === "cross_platform" ? "跨平台增长趋势" : "多游戏增长趋势",
  };
}

export async function loadWatchPage(): Promise<WatchPageData> {
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const [pick] = await sql<{ pick_type: string; game_id: number | null; name: string | null; selection_reasons: unknown; score_snapshot: { selectionScore?: number; researchScore?: number; developerValueScore?: number; watchScore?: number } | null }[]>
    `SELECT pick_type, game_id, (SELECT canonical_name FROM game_entities WHERE id = game_watch_daily_picks.game_id) AS name, selection_reasons, score_snapshot FROM game_watch_daily_picks WHERE recommendation_date = ${today} LIMIT 1`;
  const games = await loadGameRows();
  const visible = games.filter(g => !(g.manual_override as { ignored?: boolean } | null)?.ignored);
  const directions = await loadDirections(visible);
  const trends = await sql<TrendRowView[]>`
    SELECT genre_key AS "genreKey", mechanics_key AS "mechanicsKey", game_count AS "gameCount",
      market_valid_game_count AS "marketValidGameCount", growing_game_count AS "growingGameCount",
      platform_count AS "platformCount", heat_7d AS "heat7d", trend_status AS "trendStatus"
    FROM genre_trend_snapshots WHERE algorithm_version = ${TREND_ALGORITHM_VERSION} AND computed_at::date = current_date
    ORDER BY market_valid_game_count DESC, game_count DESC LIMIT 20`;
  let dailyRecommendation: WatchPageData["dailyRecommendation"] = null;
  if (pick && pick.pick_type !== "none") {
    const [g] = games.filter(x => x.game_id === pick.game_id);
    const reasons = typeof pick.selection_reasons === "string" ? JSON.parse(pick.selection_reasons) : pick.selection_reasons ?? [];
    dailyRecommendation = {
      date: today, pickType: pick.pick_type as "featured" | "research_candidate",
      gameId: pick.game_id, name: pick.name, cover: g?.cover ?? null, url: g?.url ?? null,
      platform: g?.platforms?.[0] ?? null, marketScore: g?.market_score ?? null,
      researchScore: pick.score_snapshot?.researchScore ?? null,
      watchScore: pick.score_snapshot?.watchScore ?? null, devScore: g?.developer_value_score ?? null,
      reasons, mechanics: g?.mechanics ?? [], mvpSuggestion: g?.mvp_suggestion ?? null,
    };
  }
  return {
    dailyRecommendation,
    generatedAt: new Date().toISOString(),
    stats: {
      games: visible.length,
      featured: visible.filter(g => g.status === "featured" || (g.manual_override as { pinned?: boolean } | null)?.pinned).length,
      watching: visible.filter(g => g.status === "watching").length,
      trendRows: trends.length,
    },
    directions,
    games: visible.slice(0, 60).map(g => ({
      gameId: g.game_id, name: g.canonical_name, cover: g.cover, url: g.url,
      status: g.status, pinned: (g.manual_override as { pinned?: boolean } | null)?.pinned === true,
      watchScore: g.watch_score, coverage: Number(g.coverage), marketScore: g.market_score,
      researchScore: g.research_score, devScore: g.developer_value_score,
      genre: g.genre, mechanics: g.mechanics ?? [], sessionType: g.session_type,
      mvpSuggestion: g.mvp_suggestion, risks: g.risks ?? [], platforms: g.platforms ?? [],
    })),
    trends,
  };
}
