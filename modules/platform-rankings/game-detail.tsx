// /library/game/:platform/:slug：游戏详情页（参照 gamestats 的游戏页结构，用我们自己的数据）。
// 头部大封面 + 名称 + 标签 + 去玩按钮；各门户对比表（热度/排名/在榜）；同标签相关游戏。
// 卡片点击语义自 2026-12-11 起从「直接进游戏」改为「进详情页」，去玩动作收进详情页按钮。
import { useRef } from "react";
import { useLoaderData } from "react-router";
import type { Route } from "./+types/game-detail";
import { PLATFORM_LABEL, loadGameDetail, loadRelatedGames, type GamePortalRow } from "@aihot/platform-rankings/api-data";
import { cachedPage, loadOr404 } from "@aihot/web/lib/api.server";

export { pageHeaders as headers } from "@aihot/web/lib/api.server";

type Loader = {
  game: GamePortalRow;
  portals: GamePortalRow[];
  related: GamePortalRow[];
};

export async function loader({ params, request }: Route.LoaderArgs) {
  const { platform, slug } = params;
  const detail = await loadOr404<Loader>(
    `/api/v1/games/${encodeURIComponent(platform!)}/${encodeURIComponent(slug!)}`,
    { signal: request.signal },
  );
  return cachedPage(120, { data: detail });
}

export function meta({ data }: Route.MetaArgs) {
  const name = data?.data?.game.name ?? "游戏详情";
  return [
    { title: `${name} · 游戏详情 · AIGameHot` },
    { name: "description", content: `${name} 在各 H5 游戏门户的热度、排名与在榜情况。` },
  ];
}

const playNum = (v: string | null): number | null => {
  if (!v) return null;
  const digits = v.replace(/[^0-9]/g, "");
  return digits ? Number(digits) : null;
};

const fmtNum = (n: number): string => n.toLocaleString("zh-CN");

/** 同名聚合的门户对比表（sgames/gamestats 的 "On the portals" 对应物，用我们自己的榜单数据）。 */
function PortalsTable({ portals, playUrl }: { portals: GamePortalRow[]; playUrl: string | null }) {
  return (
    <div className="overflow-x-auto rounded-control border border-line bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line bg-line/30 text-left text-xs text-ink-3">
            <th className="px-3 py-2 font-semibold">门户</th>
            <th className="px-3 py-2 font-semibold">热度（游玩次数）</th>
            <th className="px-3 py-2 font-semibold">当前排名</th>
            <th className="px-3 py-2 font-semibold">最佳排名</th>
            <th className="px-3 py-2 font-semibold">在榜天数</th>
            <th className="px-3 py-2 font-semibold">最近在榜</th>
            <th className="px-3 py-2 font-semibold">去玩</th>
          </tr>
        </thead>
        <tbody>
          {portals.map(p => {
            const n = playNum(p.playCount);
            return (
              <tr key={p.platform} className="border-b border-line/60 last:border-0">
                <td className="px-3 py-2 font-semibold">{PLATFORM_LABEL[p.platform] ?? p.platform}</td>
                <td className="px-3 py-2">{n !== null ? fmtNum(n) : "—"}</td>
                <td className="px-3 py-2">{p.currentRank !== null ? `第 ${p.currentRank} 名` : "—"}</td>
                <td className="px-3 py-2">{p.bestRank !== null ? `第 ${p.bestRank} 名` : "—"}</td>
                <td className="px-3 py-2">{p.daysOnBoard} 天</td>
                <td className="px-3 py-2 text-ink-3">{p.lastSeen ?? "—"}</td>
                <td className="px-3 py-2">
                  {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">打开 ↗</a>}
                </td>
              </tr>
            );
          })}
          {playUrl && (
            <tr className="bg-line/20">
              <td colSpan={6} className="px-3 py-2 text-ink-3">其它来源（未上榜跟踪）</td>
              <td className="px-3 py-2"><a href={playUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">打开 ↗</a></td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** 横滑行（与大厅首页的分区行同款交互）。 */
function HScroll({ children }: { children: React.ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * 640, behavior: "smooth" });
  return (
    <div className="relative">
      <div className="mb-2 flex justify-end gap-1.5">
        <button type="button" onClick={() => scroll(-1)} aria-label="向左滚动" className="h-8 w-8 rounded-control border border-line bg-white text-ink-2 hover:bg-line/40">‹</button>
        <button type="button" onClick={() => scroll(1)} aria-label="向右滚动" className="h-8 w-8 rounded-control border border-line bg-white text-ink-2 hover:bg-line/40">›</button>
      </div>
      <div ref={track} className="flex snap-x gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
    </div>
  );
}

/** 相关游戏小卡（点击进各自的详情页）。 */
function MiniCard({ g }: { g: GamePortalRow }) {
  const letter = g.name.slice(0, 1).toUpperCase();
  const hue = [...g.name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
  const n = playNum(g.playCount);
  return (
    <a href={`/library/game/${g.platform}/${g.slug}`} className="group block w-52 shrink-0 snap-start overflow-hidden rounded-xl border border-line bg-white transition-transform hover:-translate-y-0.5 hover:shadow-md">
      {g.cover
        ? <img src={g.cover} alt={g.name} loading="lazy" referrerPolicy="no-referrer" className="aspect-video w-full object-cover" />
        : <span className="flex aspect-video w-full items-center justify-center text-4xl font-black text-white" style={{ background: `hsl(${hue} 55% 45%)` }} aria-hidden>{letter}</span>}
      <span className="block truncate px-2.5 py-2 text-sm font-semibold group-hover:text-accent">{g.name}</span>
      <span className="block px-2.5 pb-2 text-xs text-ink-3">
        {PLATFORM_LABEL[g.platform] ?? g.platform}{n !== null ? ` · ${fmtNum(n)} 次游玩` : ""}
      </span>
    </a>
  );
}

export default function GameDetail() {
  const { data } = useLoaderData<typeof loader>();
  const { game, portals, related } = data;
  const otherPortalNames = portals.filter(p => !(p.platform === game.platform && p.slug === game.slug)).map(p => PLATFORM_LABEL[p.platform] ?? p.platform);
  const playUrl = game.url ?? portals.find(p => p.url)?.url ?? null;

  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8">
      <a href="/library" className="text-sm text-ink-3 hover:text-accent">← 返回游戏大厅</a>

      <div className="mt-4 flex gap-5">
        {game.cover ? (
          <img src={game.cover} alt={game.name} referrerPolicy="no-referrer" className="h-44 w-64 shrink-0 rounded-xl border border-line object-cover" />
        ) : (
          <span className="flex h-44 w-64 shrink-0 items-center justify-center rounded-xl border border-line text-6xl font-black text-white" style={{ background: `hsl(${[...game.name].reduce((s, c) => s + c.charCodeAt(0), 0) % 360} 55% 45%)` }} aria-hidden>{game.name.slice(0, 1).toUpperCase()}</span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black">{game.name}</h1>
          <p className="mt-1 text-sm text-ink-3">
            在 {portals.length} 个门户有榜单数据{otherPortalNames.length ? `（${otherPortalNames.join("、")}）` : ""} · 在榜 {game.daysOnBoard} 天
          </p>
          {game.tags.filter(x => x !== "none").length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {game.tags.filter(x => x !== "none").map(tag => (
                <a key={tag} href={`/library?tag=${encodeURIComponent(tag)}`} className="rounded-full bg-[#e2f5ea] px-2.5 py-0.5 text-xs font-semibold text-[#1a9e55] hover:opacity-80">{tag}</a>
              ))}
            </div>
          )}
          {playUrl && (
            <a href={playUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block rounded-control bg-accent px-6 py-2.5 text-sm font-bold text-white hover:opacity-90">
              立即游玩 ↗
            </a>
          )}
        </div>
      </div>

      <h2 className="mt-8 text-lg font-bold">各门户数据</h2>
      <p className="mt-1 text-xs text-ink-3">同一名称的游戏在各 H5 门户榜单上的热度与排名（名称精确匹配聚合）。</p>
      <div className="mt-3">
        <PortalsTable portals={portals} playUrl={playUrl} />
      </div>

      {related.length > 0 && (
        <>
          <h2 className="mt-8 text-lg font-bold">相关游戏</h2>
          <p className="mt-1 text-xs text-ink-3">共享分类标签的其他上榜游戏，按热度排序。</p>
          <div className="mt-3">
            <HScroll>
              {related.map(g => <MiniCard key={g.platform + ":" + g.slug} g={g} />)}
            </HScroll>
          </div>
        </>
      )}
    </main>
  );
}
