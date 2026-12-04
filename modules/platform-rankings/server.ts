// platform-rankings 的后端插座：每日榜单采集的定时任务与公开 API。
import { defineServerModule } from "@aihot/backend/modules";
import { captureAllBoards } from "./capture.ts";
import { registerRankingsApi } from "./api.ts";

export const rankingsServerModule = defineServerModule({
  name: "platform-rankings",
  schedules: [
    {
      // 每日 07:00（北京时间）采集各平台榜单。错过（worker 停机跨过 07:00）补跑一次。
      name: "rankings.capture",
      cron: "0 7 * * *",
      missed: "once",
      run: captureAllBoards,
    },
  ],
  http: registerRankingsApi,
});
