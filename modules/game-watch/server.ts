// game-watch 的后端插座（Batch 0）：模块注册与实体层能力。
// 发现任务（discover-ranking / discover-news）在 Batch 1 加入 schedules。
import { defineServerModule } from "@aihot/backend/modules";
import { seedGameEntities } from "./entities.ts";

export const gameWatchServerModule = defineServerModule({
  name: "game-watch",
  schedules: [
    {
      // 实体种子维护：每日 09:00（榜单快照后），为新入库的平台游戏补实体/映射。
      // 轻量确定性任务（无 AI 调用），错过补跑一次。
      name: "game-watch.seed-entities",
      cron: "0 9 * * *",
      missed: "once",
      run: seedGameEntities,
    },
  ],
});
