// 榜单公开 API：GET /api/v1/rankings（模块 http 挂载；web 经 apiPaths 代理）。
import type { FastifyInstance } from "fastify";
import { loadRankingsPage, loadGamesCatalog, loadGamePlatforms } from "./api-data.ts";

export function registerRankingsApi(app: FastifyInstance): void {
  app.get("/api/v1/games", async (req, reply) => {
    const q = (req.query as { platform?: string; q?: string; page?: string; ps?: string }) ?? {};
    const data = await loadGamesCatalog({
      platform: q.platform ?? null, q: q.q ?? null,
      page: Number.parseInt(q.page ?? "1", 10) || 1,
      ps: Number.parseInt(q.ps ?? "60", 10) || 60,
    });
    const platforms = await loadGamePlatforms();
    return reply.header("Cache-Control", "public, max-age=60, s-maxage=300").send({ ...data, platforms });
  });
  app.get("/api/v1/rankings", async (_req, reply) => {
    const data = await loadRankingsPage();
    if (!data) return reply.code(503).header("Cache-Control", "public, max-age=60").send({ error: "no rankings captured yet" });
    return reply.header("Cache-Control", "public, max-age=60, s-maxage=300").send(data);
  });
}
