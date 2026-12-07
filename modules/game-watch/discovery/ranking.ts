// Batch 1a：榜单渠道的候选发现。每日 07:30（榜单快照 07:00 后）读当日成功快照的
// ranking_changes：new（新上榜）为发现事件——确保实体并入 game_watch_items 候选池。
// up/down/streak 不产生新条目（已有实体的市场信号，Batch 2 直接读 ranking_changes）。
import { sql } from "@aihot/backend/db";
import { seedGameEntities } from "../entities.ts";

export interface RankingDiscoverySummary {
  /** 当日新上榜信号数。 */
  signals: number;
  /** 新建的关注条目（新发现的候选实体）。 */
  items: number;
  /** 升级为 both（已有 news 渠道发现）的条目数。 */
  both: number;
  /** 发现日期。 */
  date: string;
}

/** 今天的北京时间日期（与 ranking.capture 的口径一致）。 */
function beijingDate(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** 榜单发现：新上榜游戏 → 实体 → 候选条目。幂等（items 唯一 + discovered_via 状态机）。 */
export async function discoverFromRankings(opts: { date?: string } = {}): Promise<RankingDiscoverySummary> {
  // 先补实体（轻量幂等；当日新游戏可能还没跑 09:00 的种子）
  await seedGameEntities();
  const date = opts.date ?? beijingDate();

  // 当日 new 变化：ranking_changes.game_id 指向 platform_games.id
  const signals = await sql<{ platform_game_id: number; board_key: string }[]>`
    SELECT rc.game_id AS platform_game_id, b.board_key FROM ranking_changes rc
    JOIN ranking_boards b ON b.id = rc.board_id
    WHERE rc.capture_date = ${date} AND rc.change_type = 'new'
    ORDER BY rc.game_id`;

  let items = 0;
  let both = 0;
  for (const s of signals) {
    // platform_game → entity（种子已确保映射存在；无映射则跳过——歧义留待人工）
    const [entity] = await sql<{ id: number }[]>`
      SELECT game_id AS id FROM game_entity_platforms WHERE platform_game_id = ${s.platform_game_id} LIMIT 1`;
    if (!entity) continue;
    // 幂等 upsert：无则建（ranking）；有 news 则升 both；重跑不重复计数
    const [existing] = await sql<{ discovered_via: string }[]>`
      SELECT discovered_via FROM game_watch_items WHERE game_id = ${entity.id}`;
    if (!existing) {
      await sql`INSERT INTO game_watch_items (game_id, status, discovered_via) VALUES (${entity.id}, 'candidate', 'ranking')`;
      items += 1;
    } else if (existing.discovered_via === "news") {
      await sql`UPDATE game_watch_items SET discovered_via = 'both', updated_at = now() WHERE game_id = ${entity.id}`;
      both += 1;
    }
  }
  return { signals: signals.length, items, both, date };
}
