// game-watch 的公开 API：GET /api/v1/watch（本周方向 + 游戏研究卡 + 趋势）。
import type { FastifyInstance } from "fastify";
import { loadWatchPage } from "./watch-data.ts";

export function registerWatchApi(app: FastifyInstance): void {
  app.get("/api/v1/watch", async (_req, reply) => {
    const data = await loadWatchPage();
    return reply.header("Cache-Control", "public, max-age=300, s-maxage=900").send(data);
  });
}
