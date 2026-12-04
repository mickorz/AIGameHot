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
