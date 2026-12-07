// game-watch 的地址声明：关注页与公开 API 路径。
import { defineModule } from "@aihot/contracts/modules";

export const gameWatchModule = defineModule({
  name: "game-watch",
  pages: [{ path: "watch", file: "watchlist.tsx" }],
  apiPaths: [/^\/api\/v1\/watch/],
});
