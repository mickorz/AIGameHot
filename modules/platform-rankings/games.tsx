// /games：游戏库大全——全部已采集游戏实体的封面墙，支持平台筛选与名称搜索。
import { useLoaderData } from "react-router";
import type { Route } from "./+types/games";
import type { GamesCatalogRow } from "@aihot/platform-rankings/api-data";
import { cachedPage, loadOr404 } from "@aihot/web/lib/api.server";

export { pageHeaders as headers } from "@aihot/web/lib/api.server";

type Loader = {
  total: number;
  page: number;
  ps: number;
  platforms: Array<{ platform: string; games: number }>;
  games: GamesCatalogRow[];
  query: { platform?: string; q?: string };
};

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const query = { platform: url.searchParams.get("platform") ?? undefined, q: url.searchParams.get("q") ?? undefined };
  const data = await loadOr404<Loader>(`/api/v1/games?${url.searchParams.toString()}`, { signal: request.signal });
  return cachedPage(60, { data: { ...data, query } });
}

export function meta() {
  return [
    { title: `游戏库大全 · AIGameHot` },
    { name: "description", content: "各 H5 游戏平台榜单上的全部游戏：封面、游玩次数、在榜天数与当前排名。" },
  ];
}

const PLATFORM_LABEL: Record<string, string> = {
  playgama: "Playgama",
  poki: "Poki",
  crazygames: "CrazyGames",
  itch: "itch.io",
  bilibili_btoy: "B站 BToy",
};

function chipHref(query: { platform?: string; q?: string }, page?: number): string {
  const sp = new URLSearchParams();
  if (query.platform) sp.set("platform", query.platform);
  if (query.q) sp.set("q", query.q);
  if (page && page > 1) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/games?${qs}` : "/games";
}

const chip = (active: boolean) => `rounded-full px-3 py-1 text-xs font-semibold ${active ? "bg-accent text-white" : "bg-line/60 text-ink-2 hover:bg-line"}`;

function GameCard({ game }: { game: GamesCatalogRow }) {
  const letter = game.name.slice(0, 1).toUpperCase();
  const hue = [...game.name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
  return (
    <a
      href={game.url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="group block overflow-hidden rounded-lg border border-line bg-white transition-shadow hover:shadow-md"
      title={game.url ? "打开游戏页面" : undefined}
    >
      {game.cover ? (
        <img src={game.cover} alt={game.name} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
      ) : (
        <span className="flex aspect-[4/3] w-full items-center justify-center text-4xl font-black text-white" style={{ background: `hsl(${hue} 55% 45%)` }} aria-hidden>
          {letter}
        </span>
      )}
      <div className="p-2.5">
        <div className="truncate text-sm font-semibold group-hover:text-accent">{game.name}</div>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-ink-3">
          <span className="rounded bg-[#eef1fb] px-1.5 py-0.5">{PLATFORM_LABEL[game.platform] ?? game.platform}</span>
          {game.playCount && <span>{game.playCount} 次游玩</span>}
        </div>
        <div className="mt-1 text-xs text-ink-3">
          在榜 {game.daysOnBoard} 天{game.currentRank !== null ? ` · 当前第 ${game.currentRank} 名` : ""}
        </div>
      </div>
    </a>
  );
}

export default function Games() {
  const { data } = useLoaderData<typeof loader>();
  const activePlatform = data.query.platform ?? "";
  const activeQ = data.query.q ?? "";
  const pages = Math.max(1, Math.ceil(data.total / data.ps));
  const page = Math.min(data.page, pages);

  return (
    <main className="mx-auto max-w-[1200px] px-4 py-8">
      <h1 className="text-2xl font-black">游戏库大全</h1>
      <p className="mt-1 text-sm text-ink-3">各 H5 游戏平台榜单上的全部游戏（{data.total} 款）——点击卡片打开游戏页面。</p>

      <div className="mt-4 flex flex-wrap gap-2">
        <a href={chipHref(data.query)} className={chip(!activePlatform)}>全部</a>
        {data.platforms.map(p => (
          <a key={p.platform} href={chipHref({ ...data.query, platform: p.platform })} className={chip(activePlatform === p.platform)}>
            {PLATFORM_LABEL[p.platform] ?? p.platform}（{p.games}）
          </a>
        ))}
      </div>

      <form method="get" action="/games" className="mt-3 flex gap-2">
        {activePlatform && <input type="hidden" name="platform" value={activePlatform} />}
        <input type="search" name="q" defaultValue={activeQ} placeholder="搜游戏名…" className="w-64 rounded border border-line px-3 py-1.5 text-sm" />
        <button type="submit" className="rounded bg-accent px-4 py-1.5 text-sm font-semibold text-white">搜索</button>
      </form>

      {data.games.length === 0 ? (
        <p className="mt-10 text-center text-ink-3">没有匹配的游戏。</p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {data.games.map(game => <GameCard key={`${game.platform}/${game.slug}`} game={game} />)}
        </div>
      )}

      {pages > 1 && (
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {Array.from({ length: Math.min(pages, 10) }, (_, i) => i + 1).map(p => (
            <a key={p} href={chipHref(data.query, p)} className={p === page ? "rounded bg-accent px-3 py-1 text-sm font-semibold text-white" : "rounded bg-line/60 px-3 py-1 text-sm hover:bg-line"}>
              {p}
            </a>
          ))}
        </div>
      )}
      <p className="mt-8 text-xs text-ink-3">游玩次数由平台提供（仅部分平台）；在榜天数 = 该游戏出现在成功快照中的天数；数据每日 07:00 更新。</p>
    </main>
  );
}
