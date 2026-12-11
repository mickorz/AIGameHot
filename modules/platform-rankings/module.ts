// platform-rankings 的地址声明：榜单页与公开 API 路径（api 让 web 代理过去）。
import { defineModule } from "@aihot/contracts/modules";

export const rankingsModule = defineModule({
  name: "platform-rankings",
  pages: [{ path: "rankings", file: "rankings.tsx" }, { path: "games", file: "games.tsx" }, { path: "library", file: "library.tsx" }, { path: "library/game/:platform/:slug", file: "game-detail.tsx" }],
  apiPaths: [/^\/api\/v1\/rankings/, /^\/api\/v1\/games/],
});
