// game-watch 的后端插座：实体种子、双渠道发现、评分、AI 画像、趋势聚合、
// 生命周期（Batch 0-4A）、公开 API 与 Agent/MCP 的方向能力（Batch 4B）。
import { z } from "zod";
import { defineServerModule } from "@aihot/backend/modules";
import { seedGameEntities } from "./entities.ts";
import { discoverFromRankings } from "./discovery/ranking.ts";
import { discoverFromNews } from "./discovery/news.ts";
import { computeAllScores } from "./scoring/score.ts";
import { analyzeDueGames } from "./analysis/profile.ts";
import { computeTrends } from "./trends/aggregate.ts";
import { applyLifecycle } from "./lifecycle/transition.ts";
import { runDailyPick } from "./daily-pick/selector.ts";
import { gameWatchAbilities } from "./abilities.ts";
import { registerWatchApi } from "./api.ts";
import { loadWatchPage } from "./watch-data.ts";
import type { WatchPageData } from "./watch-data.ts";

function directionLines(data: WatchPageData): string[] {
  const lines: string[] = [];
  if (data.directions.length === 0) {
    lines.push("数据积累中：暂无达到门槛的开发方向（门槛：至少 3 款独立游戏有市场信号）。");
    return lines;
  }
  for (const d of data.directions) {
    lines.push(`**${d.title}**（${d.note}）`);
    lines.push(`- 机制：${d.mechanics.join(" + ") || "待分析"}${d.genre ? `，品类 ${d.genre}` : ""}`);
    lines.push(`- 证明游戏 ${d.marketValidGames} 款（增长 ${d.growingGames} 款），覆盖 ${d.platforms} 个平台`);
    for (const g of d.games.slice(0, 3)) lines.push(`  - ${g.name}（${g.platform}，市场 ${g.marketScore ?? "—"}${g.devScore !== null ? `，开发适配 ${g.devScore}` : ""}）`);
    if (d.mvpSuggestion) lines.push(`- MVP 建议：${d.mvpSuggestion}`);
  }
  return lines;
}

const watchAbility = {
  path: "/watch",
  title: "本周游戏开发方向",
  ask: "最近哪些 H5 游戏玩法正在升温、适合小团队开发",
  answer: async () => {
    const data = await loadWatchPage();
    return ["## 本周值得关注方向", "", ...directionLines(data)].join("\n");
  },
  etagPrefix: "game-watch-",
  cacheControl: "public, max-age=300",
  mcp: {
    tool: "get_watch_directions",
    use: "for game development directions worth watching this week",
    description: "返回本周 H5 游戏开发的值得关注的玩法方向：机制组合、证明游戏数、增长信号、平台覆盖与小团队 MVP 建议。",
    input: z.object({}),
    run: async () => {
      const data = await loadWatchPage();
      const structured = {
        generatedAt: data.generatedAt,
        directions: data.directions.map(d => ({
          kind: d.kind, title: d.title, mechanics: d.mechanics, genre: d.genre,
          marketValidGames: d.marketValidGames, growingGames: d.growingGames, platforms: d.platforms,
          mvpSuggestion: d.mvpSuggestion, note: d.note,
          games: d.games.map(g => ({ name: g.name, platform: g.platform, watchScore: g.watchScore, marketScore: g.marketScore, devScore: g.devScore })),
        })),
        trends: data.trends,
        stats: data.stats,
      };
      const lines = data.directions.map(d => `${d.title}（${d.note}，${d.marketValidGames} 款有效，${d.growingGames} 款增长）`);
      return { text: ["本周方向：", ...lines.map(l => "- " + l)].join("\n"), structured };
    },
  },
} as const;

export const gameWatchServerModule = defineServerModule({
  name: "game-watch",
  llms: () => ({
    api: [
      "GET /api/v1/watch —— Game Watch 游戏雷达：本周值得关注的玩法方向（趋势组合与单游戏信号）、游戏研究卡片（关注指数/覆盖度/机制/MVP 建议/风险）与玩法趋势表",
    ],
  }),
  models: {
    "game-watch-prefilter": { label: "Game Watch 预筛", env: "GAME_WATCH_PREFILTER_MODEL", purposes: ["game_watch_prefilter"] },
    "game-watch-extract": { label: "Game Watch 提取", env: "GAME_WATCH_EXTRACT_MODEL", purposes: ["game_watch_extract"] },
    "game-watch-profile": { label: "Game Watch 画像", env: "GAME_WATCH_PROFILE_MODEL", purposes: ["game_watch_profile"] },
  },
  http: registerWatchApi,
  agent: { abilities: [watchAbility, ...gameWatchAbilities] },
  schedules: [
    {
      // 实体种子维护：每日 09:00，为新入库的平台游戏补实体/映射。
      name: "game-watch.seed-entities",
      cron: "15 7 * * *",
      missed: "once",
      run: seedGameEntities,
    },
    {
      // 榜单候选发现：每日 07:30（rankings.capture 07:00 之后），读当日新上榜。
      name: "game-watch.discover-ranking",
      cron: "30 7 * * *",
      missed: "once",
      run: discoverFromRankings,
    },
    {
      // 新闻候选发现：每 30 分钟，水位增量扫描已归组的 facts。
      name: "game-watch.discover-news",
      cron: "*/30 * * * *",
      run: discoverFromNews,
    },
    {
      // 市场/新闻评分：每日 08:00（榜单发现后），此时画像尚未生成，只算确定性维度。
      name: "game-watch.compute-score",
      cron: "0 8 * * *",
      missed: "once",
      run: computeAllScores,
    },
    {
      // 综合评分回算（4.1）：09:00 在 AI 画像（08:30）之后重算——research/developer 分进入当日评分快照。
      name: "game-watch.recompute-score",
      cron: "0 9 * * *",
      missed: "once",
      run: computeAllScores,
    },
    {
      // AI 玩法画像与可行性（Batch 3A/3B）：每日 08:30，证据指纹幂等。
      name: "game-watch.analyze",
      cron: "30 8 * * *",
      missed: "once",
      run: analyzeDueGames,
    },
    {
      // 玩法趋势聚合（Batch 3C）：每日 09:30（画像后），纯程序计算。
      name: "game-watch.trends",
      cron: "30 9 * * *",
      missed: "once",
      run: computeTrends,
    },
    {
      // 生命周期转换（Batch 4A）：每日 10:00（趋势后），确定性规则 + 人工覆盖。
      name: "game-watch.lifecycle",
      cron: "0 10 * * *",
      missed: "once",
      run: applyLifecycle,
    },
    {
      // 每日游戏推荐（Batch 4.2）：每日 10:15（生命周期后），选当日最佳并落库。
      name: "game-watch.daily-pick",
      cron: "15 10 * * *",
      missed: "once",
      run: () => runDailyPick(),
    },
  ],
});
