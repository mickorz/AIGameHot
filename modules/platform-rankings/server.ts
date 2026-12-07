// platform-rankings 的后端插座：每日榜单采集、公开 API、榜单 RSS 与 Agent/MCP 的榜单能力。
import { z } from "zod";
import { defineServerModule } from "@aihot/backend/modules";
import { captureAllBoards } from "./capture.ts";
import { registerRankingsApi } from "./api.ts";
import { loadRankingsPage } from "./api-data.ts";
import { rankingsFeedXml } from "./feed.ts";

const boardKey = z.enum(["trending", "top_growth", "new", "popular", "top_sellers"]).optional();

const rankingsAbility = {
  path: "/rankings",
  title: "游戏平台榜单",
  ask: "H5 游戏平台的 Top / Trending 榜单排名与每日变化",
  answer: async () => {
    const data = await loadRankingsPage();
    if (!data) return "还没有榜单快照。每日 07:00（北京时间）自动采集各平台榜单。";
    const lines: string[] = [`最近采集：${new Date(data.capturedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}（北京时间）。`];
    for (const board of data.boards) {
      lines.push(``, `**${board.title}**（${board.entries.length} 款）`);
      for (const e of board.entries.slice(0, 10)) {
        const c = e.change;
        const mark = !c ? "" : c.type === "new" ? "（新上榜）" : c.type === "up" ? `（↑${c.amount}，原第 ${c.from}）` : c.type === "down" ? `（↓${c.amount}）` : "";
        lines.push(`${e.rank}. ${e.name}${mark}`);
      }
    }
    lines.push("", "来源 playgama.com 等平台首页的每日快照；排名按平台展示顺序。");
    return lines.join("\n");
  },
  etagPrefix: "rankings-",
  cacheControl: "public, max-age=300",
  mcp: {
    tool: "get_rankings",
    use: "for game platform leaderboard rankings and daily changes",
    description: "返回 H5 游戏平台（Playgama 等）各榜单的当前排名、每日变化与连续在榜天数。可选指定榜单 key（trending / top_growth / new / popular / top_sellers）与条数上限。",
    input: z.object({ board: boardKey, limit: z.number().int().min(1).max(50).optional() }),
    run: async (args: Record<string, unknown>) => {
      const data = await loadRankingsPage();
      if (!data) return { text: "还没有榜单快照（每日 07:00 自动采集）。", structured: { boards: [] } };
      const wanted = typeof args.board === "string" ? [args.board] : data.boards.map((b: { key: string }) => b.key);
      const limit = typeof args.limit === "number" ? args.limit : 10;
      const boards = data.boards.filter(b => wanted.includes(b.key)).map(board => ({
        key: board.key, title: board.title, capturedAt: board.capturedAt,
        entries: board.entries.slice(0, limit).map(e => ({
          rank: e.rank, name: e.name, slug: e.slug, change: e.change, streakDays: e.streakDays,
        })),
      }));
      const lines: string[] = [];
      for (const board of boards) {
        lines.push(`**${board.title}**（${board.entries.length} 款，采集于 ${board.capturedAt.slice(0, 10)}）`);
        for (const e of board.entries) {
          const c = e.change;
          const mark = !c ? "" : c.type === "new" ? "（新上榜）" : c.type === "up" ? `（↑${c.amount}）` : c.type === "down" ? `（↓${c.amount}）` : "";
          lines.push(`${e.rank}. ${e.name}${mark}${e.streakDays ? ` · 连续 ${e.streakDays} 天` : ""}`);
        }
        lines.push("");
      }
      return { text: lines.join("\n"), structured: { platform: data.platform, capturedAt: data.capturedAt, boards } };
    },
  },
} as const;

export const rankingsServerModule = defineServerModule({
  name: "platform-rankings",
  llms: () => ({
    api: [
      "GET /api/v1/rankings —— 五平台榜单每日快照（Playgama Trending/Top Growth/New、itch.io Top Sellers、Poki Popular、CrazyGames HOT），含排名、slug、名称、每日变化与连续在榜天数",
      "GET /api/v1/games —— 全部已采集游戏目录（270 款），可按平台筛选、按名称搜索，含当前/最佳排名、在榜天数、游玩次数、封面",
      "GET /feed/rankings.xml —— 榜单 RSS（每榜每日一条，Top 10 与变化摘要）",
    ],
  }),
  schedules: [
    {
      // 每日 07:00（北京时间）采集各平台榜单。错过（worker 停机跨过 07:00）补跑一次。
      name: "rankings.capture",
      cron: "0 7 * * *",
      missed: "once",
      run: captureAllBoards,
    },
  ],
  http: (app) => {
    registerRankingsApi(app);
    // 榜单 RSS：每榜每日一条（Top 10 与变化摘要）。
    app.get("/feed/rankings.xml", async (_req, reply) => {
      const xml = await rankingsFeedXml();
      if (!xml) return reply.code(404).type("text/plain").send("no rankings captured yet");
      return reply.header("Cache-Control", "public, max-age=300, s-maxage=900").type("application/rss+xml; charset=utf-8").send(xml);
    });
  },
  agent: { abilities: [rankingsAbility] },
});

// boardKey 的枚举给 MCP input 与 RSS 之外的调用方复用（保持一处定义）。
export type BoardKey = z.infer<typeof boardKey>;
