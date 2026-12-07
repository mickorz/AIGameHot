// game-watch 的后端插座：实体种子与双渠道候选发现（Batch 1）。
// AI 步骤（预筛/提取）经 models 插口声明，走 LLM_MODEL 默认模型，paidRequest 回执与预算熔断。
import { defineServerModule } from "@aihot/backend/modules";
import { seedGameEntities } from "./entities.ts";
import { discoverFromRankings } from "./discovery/ranking.ts";
import { discoverFromNews } from "./discovery/news.ts";
import { computeAllScores } from "./scoring/score.ts";
import { analyzeDueGames } from "./analysis/profile.ts";
import { computeTrends } from "./trends/aggregate.ts";

export const gameWatchServerModule = defineServerModule({
  name: "game-watch",
  models: {
    "game-watch-prefilter": { label: "Game Watch 预筛", env: "GAME_WATCH_PREFILTER_MODEL", purposes: ["game_watch_prefilter"] },
    "game-watch-extract": { label: "Game Watch 提取", env: "GAME_WATCH_EXTRACT_MODEL", purposes: ["game_watch_extract"] },
    "game-watch-profile": { label: "Game Watch 画像", env: "GAME_WATCH_PROFILE_MODEL", purposes: ["game_watch_profile"] },
  },
  schedules: [
    {
      // 实体种子维护：每日 09:00，为新入库的平台游戏补实体/映射。
      name: "game-watch.seed-entities",
      cron: "0 9 * * *",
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
      // 关注评分：每日 08:00（榜单发现 07:30 之后），确定性计算写评分快照。
      name: "game-watch.compute-score",
      cron: "0 8 * * *",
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
  ],
});
