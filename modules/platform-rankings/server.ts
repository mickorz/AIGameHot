// platform-rankings 的后端插座：榜单公开 API、RSS、Agent/MCP 能力与 llms 描述。
import { z } from "zod";
import { defineServerModule } from "@aihot/backend/modules";
import { loadRankingsPage } from "./api-data.ts";
import { rankingsFeedXml } from "./feed.ts";
import { captureAllBoards } from "./capture.ts";
import { enrichGameTags } from "./tags.ts";

const rankingsAbility = {
  path: "/rankings",
  title: "游戏平台榜单",
  ask: "五平台榜单排名与每日变化",
  answer: async () => {
    const data = await loadRankingsPage();
    if (!data) return "还没有榜单快照（每日 07:00 采集）。";
    const lines: string[] = [];
    for (const board of data.boards) {
      lines.push(`**${board.title}**（${board.entries.length} 款）`);
      for (const e of board.entries.slice(0, 10)) {
        const c = e.change;
        const mark = !c ? "" : c.type === "new" ? "（新上榜）" : c.type === "up" ? `（↑${c.amount}）` : c.type === "down" ? `（↓${c.amount}）` : "";
        lines.push(`${e.rank}. ${e.name}${mark}`);
      }
    }
    return lines.join("\n");
  },
  etagPrefix: "rankings-",
  cacheControl: "public, max-age=300",
  mcp: {
    tool: "get_rankings",
    use: "for game platform leaderboard rankings and daily changes",
    description: "返回五平台（Playgama/itch.io/Poki/CrazyGames/B站 BToy）榜单的当前排名、每日变化（新上榜/上升/下降/跌出）与连续在榜天数。可选指定榜单与条数上限。",
    input: z.object({ board: z.string().optional(), limit: z.number().int().min(1).max(50).optional() }),
    run: async (args: Record<string, unknown>) => {
      const data = await loadRankingsPage();
      if (!data) return { text: "还没有榜单快照。", structured: { boards: [] } };
      const wanted = typeof args.board === "string" ? [args.board] : data.boards.map(b => b.key);
      const limit = typeof args.limit === "number" ? args.limit : 10;
      const boards = data.boards.filter(b => wanted.includes(b.key)).map(board => ({
        key: board.key, title: board.title,
        entries: board.entries.slice(0, limit),
      }));
      const lines: string[] = [];
      for (const board of boards) {
        lines.push(`**${board.title}**（${board.entries.length} 款）`);
        for (const e of board.entries) {
          const c = e.change;
          const mark = !c ? "" : c.type === "new" ? "（新上榜）" : c.type === "up" ? `（↑${c.amount}）` : c.type === "down" ? `（↓${c.amount}）` : "";
          lines.push(`${e.rank}. ${e.name}${mark}`);
        }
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
      "GET /api/v1/games —— 全部已采集游戏目录，可按平台筛选、按名称搜索，支持排序（sort=plays 游玩次数 / rank 最佳排名 / 默认最新）与新品过滤（new=1 在榜不超 7 天），含当前/最佳排名、在榜天数、游玩次数、封面",
      "GET /feed/rankings.xml —— 榜单 RSS（每榜每日一条，Top 10 与变化摘要）",
    ],
  }),
  http: (app) => {
    app.get("/api/v1/rankings", async (_req, reply) => {
      const data = await loadRankingsPage();
      if (!data) return reply.code(503).header("Cache-Control", "public, max-age=60").send({ error: "no rankings captured yet" });
      return reply.header("Cache-Control", "public, max-age=60, s-maxage=300").send(data);
    });
    app.get("/api/v1/games", async (req, reply) => {
      const q = req.query as { platform?: string; q?: string; page?: string; ps?: string; sort?: string; new?: string; tag?: string };
      const { loadGamesCatalog, loadGamePlatforms } = await import("./api-data.ts");
        const { loadGameTagCounts } = await import("./tags.ts");
      const sort = q.sort === "plays" || q.sort === "rank" ? q.sort : null;
      const data = await loadGamesCatalog({
        platform: q.platform ?? null, q: q.q ?? null, tag: q.tag ?? null,
        page: Number.parseInt(q.page ?? "1", 10) || 1,
        ps: Number.parseInt(q.ps ?? "60", 10) || 60,
        sort, newOnly: q.new === "1" || q.new === "true",
      });
      const [platforms, tagCounts] = await Promise.all([loadGamePlatforms(), loadGameTagCounts()]);
      return reply.header("Cache-Control", "public, max-age=60, s-maxage=300").send({ ...data, platforms, tagCounts });
    });
    app.get("/api/v1/games/home-sections", async (_req, reply) => {
      const { loadHomeSections } = await import("./api-data.ts");
      const sections = await loadHomeSections();
      return reply.header("Cache-Control", "public, max-age=120, s-maxage=300").send(sections);
    });
    app.get("/api/v1/games/:platform/:slug", async (req, reply) => {
      const { platform, slug } = req.params as { platform: string; slug: string };
      const { loadGameDetail, loadRelatedGames } = await import("./api-data.ts");
      const detail = await loadGameDetail(platform, decodeURIComponent(slug));
      if (!detail) return reply.code(404).send({ error: "game not found" });
      const related = await loadRelatedGames(platform, slug, detail.game.tags.filter(x => x !== "none"));
      return reply.header("Cache-Control", "public, max-age=120, s-maxage=300").send({ ...detail, related });
    });
    // 榜单 RSS：每榜每日一条（Top 10 与变化摘要）。
    app.get("/feed/rankings.xml", async (_req, reply) => {
      const xml = await rankingsFeedXml();
      if (!xml) return reply.code(404).type("text/plain").send("no rankings captured yet");
      return reply.header("Cache-Control", "public, max-age=300, s-maxage=900").type("application/rss+xml; charset=utf-8").send(xml);
    });
  },
  agent: { abilities: [rankingsAbility] },
  schedules: [
    {
      // 榜单采集：每日 07:00，全部启用中的榜单。
      name: "rankings.capture",
      cron: "0 7 * * *",
      missed: "once",
      run: captureAllBoards,
    },
    {
      // 分类标签补全：每日 07:45（榜单采集完），给无标签游戏抓详情页。
      name: "rankings.tags-enrich",
      cron: "45 7 * * *",
      missed: "once",
      run: enrichGameTags,
    },
  ],
});

