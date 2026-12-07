// 证据包组装（Batch 3A/3B）：一个游戏的全部可用资料 → 证据指纹。
// 证据类型契约（评审要求）：observed（实际试玩/画面）、description（介绍声明）、
// inference（从名称/上下文推断）、unknown。当前资料形态决定 inference 为主——
// 没有试玩资料时 AI 不得声称 observed。
import { createHash } from "node:crypto";
import { sql } from "@aihot/backend/db";

export interface GameEvidencePack {
  gameId: number;
  canonicalName: string;
  /** 平台游戏资料（名称/平台/所在榜单标题）。 */
  platformGames: Array<{ platform: string; name: string; boardTitles: string[] }>;
  /** 新闻证据（fact 标题与 claims 的 evidence 引文）。 */
  newsClaims: Array<{ factTitle: string; eventType: string; quotes: string[] }>;
  /** 指纹：证据包内容 hash（相同证据不重复付费分析）。 */
  fingerprint: string;
}

export async function loadEvidencePack(gameId: number): Promise<GameEvidencePack | null> {
  const [entity] = await sql<{ canonical_name: string }[]>`SELECT canonical_name FROM game_entities WHERE id = ${gameId}`;
  if (!entity) return null;
  const platformGames = await sql<{ platform: string; name: string; boardTitles: string[] }[]>`
    SELECT pg.platform, pg.name, coalesce(array_agg(distinct b.title) FILTER (WHERE b.title IS NOT NULL), '{}') AS "boardTitles"
    FROM game_entity_platforms gep
    JOIN platform_games pg ON pg.id = gep.platform_game_id
    LEFT JOIN ranking_entries e ON e.game_id = pg.id
    LEFT JOIN ranking_snapshots s ON s.id = e.snapshot_id
    LEFT JOIN ranking_boards b ON b.id = s.board_id
    WHERE gep.game_id = ${gameId}
    GROUP BY pg.platform, pg.name`;
  // 4.1：证据含 fact 三元组（subject/action/object 是结构抽取的原文，description 级证据）
  const newsClaims = await sql<{ factTitle: string; eventType: string; quotes: string[]; triples: string[] }[]>`
    SELECT f.title AS "factTitle", l.event_type AS "eventType",
      coalesce(array_agg(distinct f.title), '{}') AS quotes,
      coalesce(array_agg(distinct concat_ws(' ', f.subject, f.action, f.object)), '{}') AS triples
    FROM game_watch_news_links l
    JOIN facts f ON f.id = l.fact_id
    WHERE l.game_id = ${gameId} AND l.confidence >= 0.5
    GROUP BY f.title, l.event_type`;
  const pack = {
    gameId, canonicalName: entity.canonical_name,
    platformGames: platformGames.map(p => ({ platform: p.platform, name: p.name, boardTitles: p.boardTitles ?? [] })),
    newsClaims: newsClaims.map(n => ({ factTitle: n.factTitle, eventType: n.eventType, quotes: [...(n.quotes ?? []), ...(n.triples ?? [])].filter(q => q && q.length > 0) })),
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(pack)).digest("hex").slice(0, 24);
  return { ...pack, fingerprint };
}
