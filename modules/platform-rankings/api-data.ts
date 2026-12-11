// /api/v1/rankings 的公开数据：三板最新排名 + 当日变化 + 快照位置历史。
// 公开出口数据走库读（模块自己的出口，第一阶段不进引擎的 publication 读取层，见设计文档 §5）。
import { sql } from "@aihot/backend/db";
import { ALGORITHM_VERSION } from "./compare.ts";

export interface RankingChangeInfo {
  type: "new" | "up" | "down" | "out";
  amount: number;
  /** 上一快照的排名（up/down/out 有）。 */
  from?: number;
}

export interface RankingEntryView {
  rank: number;
  slug: string;
  name: string;
  cover?: string | null;
  author?: string | null;
  /** 游戏游玩页地址（平台上的游戏页），榜单行点击跳转用。 */
  url?: string | null;
  change: RankingChangeInfo | null;
  streakDays: number | null;
}

export interface RankingBoardView {
  key: string;
  platform: string;
  title: string;
  capturedAt: string;
  entries: RankingEntryView[];
}

export interface RankingsPage {
  platform: string;
  capturedAt: string;
  boards: RankingBoardView[];
  /** 每次成功快照（时间正序）的位置矩阵：榜单页的历史列。 */
  history: Array<{ date: string; capturedAt: string; boards: Record<string, Array<{ slug: string; rank: number }>> }>;
}

export async function loadRankingsPage(): Promise<RankingsPage | null> {
  const boards = await sql<{ id: number; platform: string; board_key: string; title: string }[]>`
    SELECT id, platform, board_key, title FROM ranking_boards WHERE enabled ORDER BY id`;
  if (boards.length === 0) return null;

  let platform = boards[0]!.platform;
  const views: RankingBoardView[] = [];
  let capturedAt = "";

  for (const board of boards) {
    const [latest] = await sql<{ id: number; capture_date: string; created_at: Date }[]>`
      SELECT id, capture_date, created_at FROM ranking_snapshots
      WHERE board_id = ${board.id} AND status = 'success' ORDER BY capture_date DESC, created_at DESC LIMIT 1`;
    if (!latest) continue;
    const entries = await sql<{ rank: number; slug: string; name: string; game_id: number; cover_url: string | null; author: string | null; url: string | null }[]>`
      SELECT e.rank, g.external_id AS slug, g.name, e.game_id, g.cover_url, e.metrics->>'author' AS author, e.metrics->>'url' AS url
      FROM ranking_entries e
      JOIN platform_games g ON g.id = e.game_id WHERE e.snapshot_id = ${latest.id} ORDER BY e.rank`;
    const changes = await sql<{ game_id: number; change_type: "new" | "up" | "down" | "out"; change_amount: number; previous_rank: number | null; streak_days: number | null }[]>`
      SELECT game_id, change_type, change_amount, previous_rank, streak_days FROM ranking_changes
      WHERE board_id = ${board.id} AND capture_date = ${latest.capture_date} AND algorithm_version = ${ALGORITHM_VERSION}`;
    const changeByGame = new Map(changes.map(c => [c.game_id, c] as const));
    views.push({
      key: board.board_key,
      platform: board.platform,
      title: board.title,
      capturedAt: latest.created_at.toISOString(),
      entries: entries.map(e => {
        const c = changeByGame.get(e.game_id);
        return {
          rank: e.rank, slug: e.slug, name: e.name, cover: e.cover_url, author: e.author, url: e.url, streakDays: c?.streak_days ?? null,
          change: c ? { type: c.change_type, amount: c.change_amount, ...(c.previous_rank !== null ? { from: c.previous_rank } : {}) } : null,
        };
      }),
    });
    if (!capturedAt || latest.created_at > new Date(capturedAt)) capturedAt = latest.created_at.toISOString();
  }
  if (views.length === 0) return null;

  // 位置历史：最近 90 个成功快照（时间正序），按日归组的每榜排名。
  const snaps = await sql<{ id: number; date: string; created_at: Date; board_key: string }[]>`
    SELECT s.id, s.capture_date::text AS date, s.created_at, b.board_key FROM ranking_snapshots s
    JOIN ranking_boards b ON b.id = s.board_id WHERE s.status = 'success'
    ORDER BY s.capture_date DESC, s.created_at DESC LIMIT 90`;
  const entries = snaps.length > 0 ? await sql<{ snapshot_id: number; slug: string; rank: number }[]>`
    SELECT e.snapshot_id, g.external_id AS slug, e.rank FROM ranking_entries e
    JOIN platform_games g ON g.id = e.game_id WHERE e.snapshot_id IN ${sql(snaps.map(s => s.id))}` : [];
  const bySnapshot = new Map(entries.length ? snaps.map(s => [s.id, entries.filter(e => e.snapshot_id === s.id)] as const) : []);
  const history: RankingsPage["history"] = [];
  const seenDay = new Set<string>();
  for (const s of [...snaps].reverse()) {
    const day = `${s.date}T${s.created_at.toISOString().slice(11, 16)}`;
    if (seenDay.has(day)) continue;
    seenDay.add(day);
    const rows = (bySnapshot.get(s.id) ?? []).map(e => ({ slug: e.slug, rank: e.rank }));
    const existing = history.find(h => h.date === s.date && h.boards[s.board_key]);
    if (existing) existing.boards[s.board_key] = rows;
    else history.push({ date: s.date, capturedAt: s.created_at.toISOString(), boards: { [s.board_key]: rows } });
  }
  return { platform, capturedAt, boards: views, history };
}

import { loadGameTagCounts } from "./tags.ts";

/** 平台的中文展示名（游戏库/大厅的筛选 chips 与卡片来源标签用）。 */
export const PLATFORM_LABEL: Record<string, string> = {
  playgama: "Playgama", itch: "itch.io", poki: "Poki", crazygames: "CrazyGames", bilibili_btoy: "B站 BToy", studioziver: "Studio Ziver", gamestats: "GameStats 行业榜", gamepix: "GamePix", coolmath: "Coolmath Games",
};

export interface GamesCatalogRow {
  platform: string;
  slug: string;
  name: string;
  cover: string | null;
  url: string | null;
  author: string | null;
  /** 当前排名（最近一次成功快照中的名次；跨多榜取最佳）。 */
  currentRank: number | null;
  bestRank: number | null;
  /** 出现过的成功快照天数（在榜天数）。 */
  daysOnBoard: number;
  /** 最新一次的游玩次数（平台提供时才有）。 */
  playCount: string | null;
  lastSeen: string | null;
  /** 统一分类标签（榜单/详情页提取归一；none 为占位）。 */
  tags: string[];
}

/** 游戏库大全：全部已采集游戏实体的聚合视图（按平台筛选、名称搜索、分页）。 */
export async function loadGamesCatalog(opts: { platform?: string | null; q?: string | null; page?: number; ps?: number; sort?: "recent" | "plays" | "rank" | null; newOnly?: boolean; tag?: string | null } = {}): Promise<{ total: number; page: number; ps: number; games: GamesCatalogRow[] }> {
  const page = Math.max(1, opts.page ?? 1);
  const ps = Math.min(Math.max(opts.ps ?? 60, 1), 120);
  const q = opts.q?.trim() || null;
  const platform = opts.platform || null;
  const tag = opts.tag?.trim() || null;
  const newOnly = opts.newOnly ?? false;
  // 排序模式：plays = 游玩次数降序（纯数字字符串去非数字后 CAST）；rank = 历史最佳排名；默认 recent = 最近采集 + 当前排名。
  const orderBy = opts.sort === "plays"
    ? sql`NULLIF(regexp_replace(max(e.metrics->>'playCount'), '[^0-9]', '', 'g'), '')::bigint DESC NULLS LAST`
    : opts.sort === "rank"
      ? sql`min(e.rank) ASC NULLS LAST`
      : sql`max(s.capture_date) DESC, current_rank ASC NULLS LAST`;
  const newFilter = newOnly ? sql`HAVING count(DISTINCT s.capture_date) <= 7` : sql``;

  const rows = await sql<{
    platform: string; slug: string; name: string; cover_url: string | null; url: string | null; author: string | null; tags: string[] | null;
    days_on_board: number; best_rank: number | null; current_rank: number | null; play_count: string | null; last_seen: string;
  }[]>`
    SELECT g.platform, g.external_id AS slug, max(g.name) AS name,
      max(g.cover_url) AS cover_url, max(g.url) AS url, max(g.tags) AS tags,
      (array_agg(e.metrics->>'author' ORDER BY s.capture_date DESC, s.created_at DESC) FILTER (WHERE e.metrics->>'author' IS NOT NULL))[1] AS author,
      count(DISTINCT s.capture_date) AS days_on_board,
      min(e.rank) AS best_rank,
      (array_agg(e.rank ORDER BY s.capture_date DESC, s.created_at DESC))[1] AS current_rank,
      (array_agg(e.metrics->>'playCount' ORDER BY s.capture_date DESC, s.created_at DESC) FILTER (WHERE e.metrics->>'playCount' IS NOT NULL))[1] AS play_count,
      max(s.capture_date)::text AS last_seen
    FROM platform_games g
    JOIN ranking_entries e ON e.game_id = g.id
    JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
    JOIN ranking_boards b ON b.id = s.board_id
    WHERE (${platform}::text IS NULL OR g.platform = ${platform}::text)
      AND (${q}::text IS NULL OR g.name ILIKE ${"%" + (q ?? "") + "%"} OR g.external_id ILIKE ${"%" + (q ?? "") + "%"})
      AND (${tag}::text IS NULL OR g.tags && ARRAY[${tag}]::text[])
    GROUP BY g.id, g.platform, g.external_id
    ${newFilter}
    ORDER BY ${orderBy}
    LIMIT ${ps} OFFSET ${(page - 1) * ps}`;
  const [countRow] = await sql<{ total: number }[]>`
    SELECT count(*) AS total FROM (
      SELECT g.id FROM platform_games g
      JOIN ranking_entries e ON e.game_id = g.id
      JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
      WHERE (${platform}::text IS NULL OR g.platform = ${platform}::text)
        AND (${q}::text IS NULL OR g.name ILIKE ${"%" + (q ?? "") + "%"} OR g.external_id ILIKE ${"%" + (q ?? "") + "%"})
        AND (${tag}::text IS NULL OR g.tags && ARRAY[${tag}]::text[])
      GROUP BY g.id ${newFilter}) AS agg`;
  const games: GamesCatalogRow[] = rows.map(r => ({
    platform: r.platform, slug: r.slug, name: r.name, cover: r.cover_url, url: r.url, author: r.author,
    currentRank: r.current_rank, bestRank: r.best_rank, daysOnBoard: Number(r.days_on_board),
    playCount: r.play_count, lastSeen: r.last_seen, tags: r.tags ?? [],
  }));
  return { total: Number(countRow?.total ?? games.length), page, ps, games };
}

/** 随机挑一款有可玩链接的游戏（游戏大厅「随机开玩」）。 */
export async function loadRandomGame(): Promise<{ name: string; url: string } | null> {
  const [row] = await sql<{ name: string; url: string }[]>`
    SELECT max(g.name) AS name, max(g.url) AS url
    FROM platform_games g
    WHERE g.url IS NOT NULL
    GROUP BY g.id
    ORDER BY random() LIMIT 1`;
  return row ? { name: row.name, url: row.url } : null;
}

/** 游戏库的平台清单与各自游戏数（筛选器用）。 */
export async function loadGamePlatforms(): Promise<Array<{ platform: string; games: number }>> {
  return sql<{ platform: string; games: number }[]>`
    SELECT b.platform, count(DISTINCT g.id) AS games
    FROM platform_games g
    JOIN ranking_entries e ON e.game_id = g.id
    JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
    JOIN ranking_boards b ON b.id = s.board_id
    GROUP BY 1 ORDER BY 2 DESC`;
}

/** 游戏详情页的一行门户数据（同一游戏在多个门户各一行）。 */
export interface GamePortalRow {
  platform: string;
  slug: string;
  name: string;
  cover: string | null;
  url: string | null;
  tags: string[];
  currentRank: number | null;
  bestRank: number | null;
  daysOnBoard: number;
  playCount: string | null;
  lastSeen: string | null;
}

/**
 * 游戏详情：主游戏 + 同名游戏在各门户的出现（名称精确匹配聚合，宁拆勿合）。
 * 返回 null 表示 platform+slug 不存在。
 */
export async function loadGameDetail(platform: string, slug: string): Promise<{ game: GamePortalRow; portals: GamePortalRow[] } | null> {
  const rows = await sql<{
    platform: string; slug: string; name: string; cover_url: string | null; url: string | null; tags: string[];
    current_rank: number | null; best_rank: number | null; days_on_board: number; play_count: string | null; last_seen: string | null;
  }[]>
    `SELECT g.platform, g.external_id AS slug, g.name, g.cover_url, g.url, g.tags,
      (array_agg(e.rank ORDER BY s.capture_date DESC, s.created_at DESC))[1] AS current_rank,
      min(e.rank) AS best_rank,
      count(DISTINCT s.capture_date) AS days_on_board,
      (array_agg(e.metrics->>'playCount' ORDER BY s.capture_date DESC, s.created_at DESC) FILTER (WHERE e.metrics->>'playCount' IS NOT NULL))[1] AS play_count,
      max(s.capture_date)::text AS last_seen
    FROM platform_games g
    LEFT JOIN ranking_entries e ON e.game_id = g.id
    LEFT JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
    WHERE lower(btrim(g.name)) = (SELECT lower(btrim(name)) FROM platform_games WHERE platform = ${platform} AND external_id = ${slug})
    GROUP BY g.id, g.platform, g.external_id, g.name, g.cover_url, g.url, g.tags
    ORDER BY g.platform`;
  if (rows.length === 0) return null;
  const toRow = (r: (typeof rows)[number]): GamePortalRow => ({
    platform: r.platform, slug: r.slug, name: r.name, cover: r.cover_url, url: r.url, tags: r.tags ?? [],
    currentRank: r.current_rank, bestRank: r.best_rank, daysOnBoard: Number(r.days_on_board), playCount: r.play_count, lastSeen: r.last_seen,
  });
  const game = rows.find(r => r.platform === platform && r.slug === slug);
  if (!game) return null;
  return { game: toRow(game), portals: rows.map(toRow) };
}

/** 相关游戏：与指定标签集相交的其他游戏，按游玩次数排序。 */
export async function loadRelatedGames(platform: string, slug: string, tags: string[], limit = 8): Promise<GamePortalRow[]> {
  if (tags.length === 0) return [];
  const rows = await sql<{
    platform: string; slug: string; name: string; cover_url: string | null; url: string | null; tags: string[];
    current_rank: number | null; best_rank: number | null; days_on_board: number; play_count: string | null; last_seen: string | null;
  }[]>
    `SELECT g.platform, g.external_id AS slug, g.name, g.cover_url, g.url, g.tags,
      (array_agg(e.rank ORDER BY s.capture_date DESC, s.created_at DESC))[1] AS current_rank,
      min(e.rank) AS best_rank,
      count(DISTINCT s.capture_date) AS days_on_board,
      (array_agg(e.metrics->>'playCount' ORDER BY s.capture_date DESC, s.created_at DESC) FILTER (WHERE e.metrics->>'playCount' IS NOT NULL))[1] AS play_count,
      max(s.capture_date)::text AS last_seen
    FROM platform_games g
    LEFT JOIN ranking_entries e ON e.game_id = g.id
    LEFT JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
    WHERE g.tags && ${tags}::text[] AND NOT (g.platform = ${platform} AND g.external_id = ${slug})
    GROUP BY g.id, g.platform, g.external_id, g.name, g.cover_url, g.url, g.tags
    ORDER BY NULLIF(regexp_replace(max(e.metrics->>'playCount'), '[^0-9]', '', 'g'), '')::bigint DESC NULLS LAST
    LIMIT ${limit}`;
  return rows.map(r => ({
    platform: r.platform, slug: r.slug, name: r.name, cover: r.cover_url, url: r.url, tags: r.tags ?? [],
    currentRank: r.current_rank, bestRank: r.best_rank, daysOnBoard: Number(r.days_on_board), playCount: r.play_count, lastSeen: r.last_seen,
  }));
}

/** 门户首页分区：热门 12 + 新品 12 + 游戏数最多的前 8 个标签各 12 款（服务端一次集齐，避免客户端多次往返）。 */
export async function loadHomeSections(): Promise<{
  hot: GamePortalRow[];
  fresh: GamePortalRow[];
  platforms: Array<{ platform: string; games: number }>;
  total: number;
  tagCounts: Array<{ tag: string; games: number }>;
  sections: Array<{ tag: string; games: GamePortalRow[] }>;
}> {
  const [hot, fresh, tagCounts, platforms, totalRow] = await Promise.all([
    loadGamesCatalog({ sort: "plays", ps: 12 }),
    loadGamesCatalog({ newOnly: true, ps: 12 }),
    loadGameTagCounts(),
    loadGamePlatforms(),
    loadGamesCatalog({ ps: 1 }),
  ]);
  const total = totalRow.total;
  const topTags = tagCounts.filter(c => c.games >= 4).slice(0, 8);
  const sections = await Promise.all(topTags.map(async c => ({
    tag: c.tag,
    games: (await loadGamesCatalog({ tag: c.tag, sort: "plays", ps: 12 })).games,
  })));
  return {
    hot: hot.games,
    fresh: fresh.games,
    platforms,
    total,
    tagCounts,
    sections: sections.filter(s => s.games.length >= 4).map(s => ({ tag: s.tag, games: s.games })),
  };
}
