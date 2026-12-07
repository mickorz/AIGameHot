// Game Watch 的 Agent/MCP 能力（Batch 4B 补全）：
//   get_watch_directions —— 本周方向（已有）
//   get_game_catalog —— 游戏库大全（全部已采集游戏，平台/搜索/分页）
//   get_game_history —— 单游戏研究档案（每日位置、在榜天数、评分与证据）
import { z } from "zod";
import { sql } from "@aihot/backend/db";
import type { AgentAbility } from "@aihot/backend/modules";

const PLATFORM_KEYS = ["playgama", "poki", "crazygames", "itch", "bilibili_btoy"] as const;

const catalogAbility: AgentAbility = {
  path: "/games",
  title: "游戏库大全",
  ask: "各平台榜单上的全部游戏目录（可按平台筛选、名称搜索）",
  answer: async () => {
    const platform = null;
    const q = null;
    const limit = 30;
    const games = await sql<{ name: string; platform: string; url: string | null; cover_url: string | null; current_rank: number | null; best_rank: number | null; days_on_board: number; play_count: string | null }[]>`
      SELECT g.platform, g.external_id AS slug, max(g.name) AS name, max(g.cover_url) AS cover_url, max(g.url) AS url,
        count(DISTINCT s.capture_date) AS days_on_board,
        min(e.rank) AS best_rank,
        (array_agg(e.rank ORDER BY s.capture_date DESC))[1] AS current_rank,
        (array_agg(e.metrics->>'playCount' ORDER BY s.capture_date DESC) FILTER (WHERE e.metrics->>'playCount' IS NOT NULL))[1] AS play_count
      FROM platform_games g
      JOIN ranking_entries e ON e.game_id = g.id
      JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
      JOIN ranking_boards b ON b.id = s.board_id
      WHERE (${platform}::text IS NULL OR g.platform = ${platform}::text)
        AND (${q}::text IS NULL OR g.name ILIKE ${q})
      GROUP BY g.id, g.platform, g.external_id
      ORDER BY max(s.capture_date) DESC, current_rank ASC NULLS LAST
      LIMIT ${limit}`;
    const lines: string[] = [`共 ${games.length} 款游戏：`];
    for (const g of games) {
      const play = g.play_count ? ` · 游玩 ${g.play_count}` : "";
      lines.push(`- **${g.name}**（${g.platform}）第 ${g.current_rank ?? "—"} 名 · 在榜 ${g.days_on_board} 天${play}`);
    }
    return lines.join("\n");
  },
  etagPrefix: "game-catalog-",
  cacheControl: "public, max-age=300",
  mcp: {
    tool: "get_game_catalog",
    use: "to list games captured from the platform boards, filterable by platform and name",
    description: "列出 H5 游戏平台榜单采集到的全部游戏：名称、平台、当前/最佳排名、在榜天数与游玩次数。可按平台与名称筛选。",
    input: z.object({
      platform: z.enum(["playgama", "poki", "crazygames", "itch", "bilibili_btoy"]).optional(),
      q: z.string().max(60).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }),
    run: async (args: Record<string, unknown>) => {
      const platform = typeof args.platform === "string" && PLATFORM_KEYS.includes(args.platform as never) ? args.platform : null;
      const q = typeof args.q === "string" && args.q.trim() ? `%${args.q.trim()}%` : null;
      const limit = typeof args.limit === "number" && args.limit >= 1 && args.limit <= 100 ? Math.floor(args.limit) : 30;
      const games = await sql<{ name: string; platform: string; url: string | null; current_rank: number | null; best_rank: number | null; days_on_board: number; play_count: string | null }[]>`
        SELECT g.platform, g.external_id AS slug, max(g.name) AS name, max(g.url) AS url,
          count(DISTINCT s.capture_date) AS days_on_board,
          min(e.rank) AS best_rank,
          (array_agg(e.rank ORDER BY s.capture_date DESC))[1] AS current_rank,
          (array_agg(e.metrics->>'playCount' ORDER BY s.capture_date DESC) FILTER (WHERE e.metrics->>'playCount' IS NOT NULL))[1] AS play_count
        FROM platform_games g
        JOIN ranking_entries e ON e.game_id = g.id
        JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
        JOIN ranking_boards b ON b.id = s.board_id
        WHERE (${platform}::text IS NULL OR g.platform = ${platform}::text)
          AND (${q}::text IS NULL OR g.name ILIKE ${q})
        GROUP BY g.id, g.platform, g.external_id
        ORDER BY max(s.capture_date) DESC, current_rank ASC NULLS LAST
        LIMIT ${limit}`;
      const structured = games.map(g => ({ name: g.name, platform: g.platform, currentRank: g.current_rank, bestRank: g.best_rank, daysOnBoard: g.days_on_board, playCount: g.play_count, url: g.url }));
      const text = games.map(g => `${g.name}（${g.platform}）：第 ${g.current_rank ?? "—"} 名 · 在榜 ${g.days_on_board} 天${g.play_count ? ` · 游玩 ${g.play_count}` : ""} · ${g.url ?? ""}`).join("\n");
      return { text: `共 ${games.length} 款游戏：\n${text}`, structured: { count: games.length, games: structured } };
    },
  },
};

const historyAbility: AgentAbility = {
  path: "/game-history",
  title: "游戏位置历史",
  ask: "一款游戏在各榜单的每日位置历史与趋势",
  answer: async () => {
    const rows = await sql<{ name: string; platform: string; capture_date: string; board_key: string; rank: number; play_count: string | null }[]>`
      SELECT g.name, g.platform, s.capture_date::text AS capture_date, b.board_key, e.rank,
        (array_agg(e.metrics->>'playCount' ORDER BY s.capture_date DESC) FILTER (WHERE e.metrics->>'playCount' IS NOT NULL))[1] AS play_count
      FROM platform_games g
      JOIN game_entity_platforms gep ON gep.platform_game_id = g.id
      JOIN ranking_entries e ON e.game_id = g.id
      JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
      JOIN ranking_boards b ON b.id = s.board_id
      GROUP BY g.id, g.name, g.platform, s.capture_date, b.board_key, e.rank
      ORDER BY g.id, s.capture_date DESC LIMIT 60`;
    if (rows.length === 0) return "还没有游戏位置记录。";
    const lines: string[] = ["各游戏最近的位置记录（按日期倒序）："];
    for (const r of rows) {
      lines.push(`- ${r.capture_date} · ${r.platform} · ${r.name} · 第 ${r.rank} 名${r.play_count ? ` · 游玩 ${r.play_count}` : ""}`);
    }
    return lines.join("\n");
  },
  etagPrefix: "game-history-",
  cacheControl: "public, max-age=300",
  mcp: {
    tool: "get_game_history",
    use: "for a game's daily leaderboard position history",
    description: "查询指定游戏在所有榜单的每日位置历史：日期、榜单、排名与游玩次数。参数 name 为游戏名称（可部分匹配）。",
    input: z.object({ name: z.string().min(1).max(80) }),
    run: async (args: Record<string, unknown>) => {
      const name = typeof args.name === "string" ? args.name.trim() : "";
      const rows = await sql<{ name: string; platform: string; capture_date: string; board_key: string; rank: number; play_count: string | null }[]>`
        SELECT g.name, g.platform, s.capture_date::text AS capture_date, b.board_key, e.rank,
          (array_agg(e.metrics->>'playCount' ORDER BY s.capture_date DESC) FILTER (WHERE e.metrics->>'playCount' IS NOT NULL))[1] AS play_count
        FROM platform_games g
        JOIN game_entity_platforms gep ON gep.platform_game_id = g.id
        JOIN ranking_entries e ON e.game_id = g.id
        JOIN ranking_snapshots s ON s.id = e.snapshot_id AND s.status = 'success'
        JOIN ranking_boards b ON b.id = s.board_id
        WHERE g.name ILIKE ${"%" + name + "%"}
        GROUP BY g.id, g.name, g.platform, s.capture_date, b.board_key, e.rank
        ORDER BY g.id, s.capture_date DESC LIMIT 200`;
      if (rows.length === 0) return { text: `没有找到「${name}」的位置记录。`, structured: { count: 0, rows: [] } };
      const grouped = new Map<string, Array<{ date: string; board: string; rank: number; playCount: string | null }>>();
      for (const r of rows) {
        const list = grouped.get(r.name) ?? [];
        list.push({ date: r.capture_date, board: r.board_key, rank: r.rank, playCount: r.play_count });
        grouped.set(r.name, list);
      }
      const structured = [...grouped.entries()].map(([game, history]) => ({ game, history }));
      const text = structured.map(({ game, history }) =>
        `${game}：\n` + history.map(h => `- ${h.date} · ${h.board} · 第 ${h.rank} 名${h.playCount ? ` · 游玩 ${h.playCount}` : ""}`).join("\n")
      ).join("\n");
      return { text, structured: { count: structured.length, games: structured } };
    },
  },
};

export const gameWatchAbilities: AgentAbility[] = [catalogAbility, historyAbility];

const catalogTools = {
  tools: [
    { name: "aigamehot_get_game_catalog", does: { zh: "游戏库大全：各平台榜单上的全部游戏目录", en: "Catalog of all games captured from the boards" }, ask: { zh: "列出 Playgama 上的全部游戏。", en: "List all games on Playgama." } },
    { name: "aigamehot_get_game_history", does: { zh: "游戏位置历史：某游戏在各榜单的每日位置", en: "A game's daily leaderboard position history" }, ask: { zh: "查一下 Subway Surfers 的榜单位置历史。", en: "Show Subway Surfers' leaderboard history." } },
  ],
};

export { catalogAbility as gameCatalogAbility, historyAbility as gameHistoryAbility, catalogTools as gameCatalogTools };
