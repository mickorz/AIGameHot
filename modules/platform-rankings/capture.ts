// 榜单采集业务：每日快照的状态机与变化计算入库。
// 状态机约束（设计文档 §3）：失败不生成 entries、不参与变化计算；同板同日只有一条 success
// （部分唯一索引），重复触发同一天的采集跳过而不是重复记录。
import { sql } from "@aihot/backend/db";

import { capturePlaygamaBoards, PLAYGAMA_DEFAULT_BOARDS, PLAYGAMA_PLATFORM, fingerprint } from "./adapters/playgama.ts";
import { ALGORITHM_VERSION, computeChanges, streakDays } from "./compare.ts";
import type { BoardCapture, GameRankEntry } from "./types.ts";

export interface CaptureSummary {
  boards: Array<{ board: string; state: "skipped" | "success" | "failed"; games?: number; changes?: number; error?: string }>;
  capturedAt: string;
}

/** 首次运行时登记 Playgama 的默认榜单（ON CONFLICT DO NOTHING：后台改过的配置不受影响）。 */
export async function ensureDefaultBoards(): Promise<void> {
  for (const [boardKey, cfg] of Object.entries(PLAYGAMA_DEFAULT_BOARDS)) {
    await sql`
      INSERT INTO ranking_boards (platform, board_key, title, adapter, config)
      VALUES (${PLAYGAMA_PLATFORM}, ${boardKey}, ${cfg.anchor}, 'playgama_home', ${sql.json({ anchor: cfg.anchor } as never)})
      ON CONFLICT (platform, board_key) DO NOTHING`;
  }
}

async function loadEnabledBoards() {
  return sql<{ id: number; platform: string; board_key: string; title: string; adapter: string; config: Record<string, unknown> }[]>`
    SELECT id, platform, board_key, title, adapter, config FROM ranking_boards WHERE enabled ORDER BY id`;
}

/** 今天的北京时间日期（capture_date 的口径，与计划的 07:00 采集时段一致）。 */
function beijingDate(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** 连续在榜天数：最近 60 天该榜的成功快照日期序列（倒序）与每日在榜集合。 */
async function streakContext(boardId: number, beforeDate: string) {
  const snaps = await sql<{ id: number; capture_date: string }[]>`
    SELECT id, capture_date::text AS capture_date FROM ranking_snapshots
    WHERE board_id = ${boardId} AND status = 'success' AND capture_date <= ${beforeDate}
    ORDER BY capture_date DESC LIMIT 60`;
  if (snaps.length === 0) return { dates: [] as string[], present: [] as Set<number>[] };
  const ids = snaps.map(s => s.id);
  const entries = await sql<{ snapshot_id: number; game_id: number }[]>`
    SELECT snapshot_id, game_id FROM ranking_entries WHERE snapshot_id IN ${sql(ids)}`;
  const presentByDate = snaps.map(s => new Set(entries.filter(e => e.snapshot_id === s.id).map(e => e.game_id)));
  const dates = snaps.map(s => s.capture_date);
  return { dates, present: presentByDate };
}

/** 单板入库：快照 running → games/entries → success → changes。返回写入的变化行数。 */
async function captureBoard(board: { id: number; board_key: string; platform: string; title: string; config: Record<string, unknown> },
  capture: BoardCapture, captureDate: string): Promise<{ state: "skipped" | "success"; games: number; changes: number }> {
  const todaySuccess = await sql<{ id: number }[]>`
    SELECT id FROM ranking_snapshots WHERE board_id = ${board.id} AND capture_date = ${captureDate} AND status = 'success' LIMIT 1`;
  if (todaySuccess.length > 0) return { state: "skipped", games: 0, changes: 0 };

  const entries: GameRankEntry[] = capture.boards[board.board_key] ?? [];
  if (entries.length === 0) {
    await sql`INSERT INTO ranking_snapshots (board_id, capture_date, status, error, finished_at)
      VALUES (${board.id}, ${captureDate}, 'failed', 'board not found on the page (anchor mismatch?)', now())`;
    throw new Error(`board ${board.board_key}: no entries parsed`);
  }

  const [snapshot] = await sql<{ id: number }[]>`
    INSERT INTO ranking_snapshots (board_id, capture_date, status) VALUES (${board.id}, ${captureDate}, 'running') RETURNING id`;
  try {
    // upsert 游戏实体，拿回 game_id
    const values = entries.map(e => ({ platform: capture.platform, external_id: e.externalId, name: e.name || e.externalId, url: `https://playgama.com/game/${e.externalId}` }));
    const gameRows = await sql<{ id: number; external_id: string }[]>`
      INSERT INTO platform_games ${sql(values)}
      ON CONFLICT (platform, external_id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
      RETURNING id, external_id`;
    const gameIdBySlug = new Map(gameRows.map(g => [g.external_id, g.id] as const));

    await sql`INSERT INTO ranking_entries ${sql(entries.map(e => ({ snapshot_id: snapshot!.id, game_id: gameIdBySlug.get(e.externalId)!, rank: e.rank })))}`;
    await sql`UPDATE ranking_snapshots SET status = 'success', game_count = ${entries.length},
      content_fingerprint = ${fingerprint(entries)}, finished_at = now() WHERE id = ${snapshot!.id}`;

    // 变化计算：与上一条成功快照（早于今天）对比
    const [previous] = await sql<{ id: number }[]>`
      SELECT id FROM ranking_snapshots WHERE board_id = ${board.id} AND status = 'success'
        AND capture_date < ${captureDate} ORDER BY capture_date DESC, created_at DESC LIMIT 1`;
    let changeCount = 0;
    if (previous) {
      const prevEntries = await sql<{ game_id: number; rank: number }[]>`
        SELECT game_id, rank FROM ranking_entries WHERE snapshot_id = ${previous.id} ORDER BY rank`;
      const { dates, present } = await streakContext(board.id, captureDate);
      const streaks = new Map<number, number>();
      for (const g of entries) {
        const gameId = gameIdBySlug.get(g.externalId)!;
        streaks.set(gameId, streakDays(dates, present, gameId));
      }
      const changes = computeChanges(prevEntries.map(e => ({ gameId: e.game_id, rank: e.rank })), entries.map(e => ({ gameId: gameIdBySlug.get(e.externalId)!, rank: e.rank })), streaks);
      if (changes.length > 0) {
        const changeValues = changes.map(c => ({
          game_id: c.gameId, board_id: board.id, capture_date: captureDate,
          previous_rank: c.previousRank, current_rank: c.currentRank,
          change_type: c.changeType, change_amount: c.changeAmount, streak_days: c.streakDays,
          comparison_snapshot_id: previous.id, algorithm_version: ALGORITHM_VERSION,
        }));
        await sql`INSERT INTO ranking_changes ${sql(changeValues)}
          ON CONFLICT (board_id, game_id, capture_date, algorithm_version) DO NOTHING`;
      }
      changeCount = changes.length;
    }
    return { state: "success", games: entries.length, changes: changeCount };
  } catch (error) {
    await sql`UPDATE ranking_snapshots SET status = 'failed', error = ${String(error instanceof Error ? error.message : error).slice(0, 500)}, finished_at = now()
      WHERE id = ${snapshot!.id}`;
    throw error;
  }
}

/** 采集全部启用的榜单。一个平台一个 adapter 调用；单板失败不影响其他板。 */
export async function captureAllBoards(): Promise<CaptureSummary> {
  await ensureDefaultBoards();
  const boards = await loadEnabledBoards();
  const captureDate = beijingDate();
  const summary: CaptureSummary = { boards: [], capturedAt: new Date().toISOString() };

  // 按 adapter 分组（Playgama 的三板共享一次抓取）
  const byAdapter = new Map<string, { id: number; platform: string; board_key: string; title: string; adapter: string; config: Record<string, unknown> }[]>();
  for (const board of boards) {
    const list = byAdapter.get(board.adapter) ?? [];
    list.push(board);
    byAdapter.set(board.adapter, list);
  }

  for (const [adapter, list] of byAdapter) {
    try {
      let capture: BoardCapture;
      if (adapter === "playgama_home") {
        const configs: Record<string, { anchor: string }> = {};
        for (const board of list) configs[board.board_key] = { anchor: String(board.config?.anchor ?? board.title) };
        capture = await capturePlaygamaBoards(configs);
      } else {
        for (const board of list) {
          summary.boards.push({ board: board.board_key, state: "failed", error: `unknown adapter ${adapter}` });
        }
        continue;
      }
      for (const board of list) {
        try {
          const done = await captureBoard(board, capture, captureDate);
          summary.boards.push({ board: board.board_key, ...done });
        } catch (error) {
          summary.boards.push({ board: board.board_key, state: "failed", error: String(error instanceof Error ? error.message : error).slice(0, 200) });
        }
      }
    } catch (error) {
      for (const board of list) {
        summary.boards.push({ board: board.board_key, state: "failed", error: String(error instanceof Error ? error.message : error).slice(0, 200) });
      }
    }
  }
  return summary;
}
