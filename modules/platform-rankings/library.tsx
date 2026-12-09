// /library：游戏大厅——sgames 门户风格的游戏封面墙（大卡片、NEW 徽章、热度与搜索），
// 面向玩家的浏览入口；/games 保留研究视角（排名、在榜天数）。
import { redirect } from "react-router";
import { useRef } from "react";
import { useLoaderData } from "react-router";
import type { Route } from "./+types/library";
import type { GamesCatalogRow } from "@aihot/platform-rankings/api-data";
import { cachedPage, loadOr404 } from "@aihot/web/lib/api.server";

export { pageHeaders as headers } from "@aihot/web/lib/api.server";

type Loader = {
  total: number;
  page: number;
  ps: number;
  platforms: Array<{ platform: string; games: number }>;
  tagCounts: Array<{ tag: string; games: number }>;
  games: GamesCatalogRow[];
  query: { platform?: string; q?: string; sort?: string; new?: string; tag?: string };
  /** 门户首页模式（无任何筛选参数时）：sgames 风格的多分区横滑布局。 */
  home?: {
    hot: GamesCatalogRow[];
    fresh: GamesCatalogRow[];
    sections: Array<{ tag: string; games: GamesCatalogRow[] }>;
  };
};

/** 分类标签的中文显示名（词表内的英文标准写法 → 中文；已是中文的标签原样展示）。 */
const TAG_LABEL: Record<string, string> = {
  Simulation: "模拟经营", Action: "动作射击", Arcade: "街机", Racing: "竞速", Puzzle: "益智",
  Skill: "技巧", Sports: "体育", Clicker: "点击", Strategy: "策略", Physics: "物理",
  Multiplayer: "多人", Adventure: "冒险", Idle: "放置挂机", Runner: "跑酷",
  "Hidden Object": "找东西", Horror: "恐怖", Merge: "消除", Crafting: "建造", Drawing: "绘画",
  Stickman: "火柴人", Casual: "休闲", Cooking: "烹饪", "Dress-up": "换装", Minecraft: "我的世界",
  Trivia: "问答", Match: "三消", Word: "文字",
};

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const query = {
    platform: url.searchParams.get("platform") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    sort: url.searchParams.get("sort") ?? undefined,
    new: url.searchParams.get("new") ?? undefined,
    tag: url.searchParams.get("tag") ?? undefined,
  };
  // 随机开玩：取一款有链接的游戏 302 过去，不留中间页。
  if (query.sort === "random") {
    const { loadRandomGame } = await import("@aihot/platform-rankings/api-data");
    const game = await loadRandomGame();
    if (!game) throw new Response("还没有可跳转的游戏", { status: 503 });
    throw redirect(game.url, { status: 302 });
  }
  const sp = new URLSearchParams(url.searchParams);
  const data = await loadOr404<Loader>(`/api/v1/games?${sp.toString()}`, { signal: request.signal });
  // 门户首页模式：无任何筛选时，像 sgames 首页那样按分区展示（热门 / 新品 / 各分类横滑行）。
  const isHome = !query.platform && !query.q && !query.sort && !query.new && !query.tag;
  if (isHome) {
    const { tagCounts: counts } = data as Loader;
    const topTags = counts.filter(c => c.games >= 4).slice(0, 8);
    const [hot, fresh, ...sections] = await Promise.all([
      loadOr404<Loader>("/api/v1/games?sort=plays&ps=12", { signal: request.signal }),
      loadOr404<Loader>("/api/v1/games?new=1&ps=12", { signal: request.signal }),
      ...topTags.map(c => loadOr404<Loader>(`/api/v1/games?tag=${encodeURIComponent(c.tag)}&sort=plays&ps=12`, { signal: request.signal })),
    ]);
    return cachedPage(60, {
      data: {
        ...data,
        query,
        home: {
          hot: hot.games, fresh: fresh.games,
          sections: topTags.map((c, i) => ({ tag: c.tag, games: sections[i]?.games ?? [] })).filter(s => s.games.length >= 4),
        },
      },
    });
  }
  return cachedPage(60, { data: { ...data, query } });
}

export function meta() {
  return [
    { title: `游戏大厅 · AIGameHot` },
    { name: "description", content: "H5 小游戏大厅：各平台热门游戏一网打尽，按平台浏览或搜索直达。" },
  ];
}

const PLATFORM_LABEL: Record<string, string> = {
  playgama: "Playgama", itch: "itch.io", poki: "Poki", crazygames: "CrazyGames", bilibili_btoy: "B站 BToy", studioziver: "Studio Ziver",
};

function chipHref(query: { platform?: string; q?: string; sort?: string; new?: string }, page?: number): string {
  const sp = new URLSearchParams();
  if (query.q) sp.set("q", query.q);
  if (query.platform) sp.set("platform", query.platform);
  if (query.sort) sp.set("sort", query.sort);
  if (query.new) sp.set("new", query.new);
  if (page && page > 1) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/library?${qs}` : "/library";
}

const chip = (active: boolean) => `rounded-full px-3.5 py-1.5 text-xs font-semibold ${active ? "bg-accent text-white" : "bg-line/60 text-ink-2 hover:bg-line"}`;

/** 侧栏分类（复刻 sgames 左栏）：点击按名称关键词搜索；覆盖随采集增长，后续接入真实 tags 数据。 */
/** 侧栏分类：从 API 的 tagCounts（真实标签 + 数量）动态生成，替代早期的关键词搜索分类。 */
function CategoryNav({ activeQ, activePlatform, activeSort, activeNew, activeTag, tagCounts }: { activeQ: string; activePlatform: string; activeSort?: string; activeNew?: boolean; activeTag?: string; tagCounts: Array<{ tag: string; games: number }> }) {
  const item = (label: string, href: string, active: boolean) => (
    <a href={href} className={`block rounded-lg px-3 py-1.5 text-sm ${active ? "bg-accent/10 font-semibold text-accent" : "text-ink-2 hover:bg-line/40"}`}>{label}</a>
  );
  const base = activePlatform ? `/library?platform=${activePlatform}` : "/library";
  const withQuery = (extra: string) => `/library?${[activePlatform ? `platform=${activePlatform}` : null, extra].filter(Boolean).join("&")}`;
  const quick = [
    { label: "热门游玩", href: withQuery("sort=plays"), active: activeSort === "plays" },
    { label: "最佳排名", href: withQuery("sort=rank"), active: activeSort === "rank" },
    { label: "最新上架", href: withQuery("new=1"), active: activeNew },
    { label: "随机开玩", href: withQuery("sort=random"), active: false, blank: true },
  ];
  const tagHref = (tag: string) => {
    const sp = new URLSearchParams();
    if (activePlatform) sp.set("platform", activePlatform);
    sp.set("tag", tag);
    return `/library?${sp.toString()}`;
  };
  return (
    <nav aria-label="游戏分类">
      <div className="hidden md:block">
        <div className="sticky top-6 space-y-0.5">
          {item("全部游戏", base, !activeQ && !activeSort && !activeNew && !activeTag)}
          {quick.map(q => q.blank
            ? <a key={q.label} href={q.href} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-3 py-1.5 text-sm text-ink-2 hover:bg-line/40">{q.label}</a>
            : item(q.label, q.href, q.active))}
          <div className="my-2 border-t border-line" aria-hidden />
          {tagCounts.map(c => (
            <a key={c.tag} href={tagHref(c.tag)} className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-sm ${activeTag === c.tag ? "bg-accent/10 font-semibold text-accent" : "text-ink-2 hover:bg-line/40"}`}>
              <span>{TAG_LABEL[c.tag] ?? c.tag}</span>
              <span className="text-xs text-ink-3">{c.games}</span>
            </a>
          ))}
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 md:hidden">
        {item("全部", base, !activeQ && !activeSort && !activeNew && !activeTag)}
        {quick.map(q => (
          <a key={q.label} href={q.href} target={q.blank ? "_blank" : undefined} rel={q.blank ? "noopener noreferrer" : undefined} className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${q.active ? "bg-accent text-white" : "bg-line/60 text-ink-2"}`}>{q.label}</a>
        ))}
        {tagCounts.map(c => (
          <a key={c.tag} href={tagHref(c.tag)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${activeTag === c.tag ? "bg-accent text-white" : "bg-line/60 text-ink-2"}`}>{TAG_LABEL[c.tag] ?? c.tag} {c.games}</a>
        ))}
      </div>
    </nav>
  );
}

/** sgames 风格大卡片：4:3 封面、NEW 徽章（在榜 ≤7 天）、游玩次数、底部名称条。 */
function LobbyCard({ game }: { game: GamesCatalogRow }) {
  const letter = game.name.slice(0, 1).toUpperCase();
  const hue = [...game.name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
  const isNew = game.daysOnBoard <= 7;
  return (
    <a
      href={game.url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="group relative block overflow-hidden rounded-xl border border-line bg-white transition-transform hover:-translate-y-0.5 hover:shadow-lg"
      title={game.url ? `打开 ${game.name}` : undefined}
    >
      {game.cover ? (
        <img src={game.cover} alt={game.name} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
      ) : (
        <span className="flex aspect-[4/3] w-full items-center justify-center text-5xl font-black text-white" style={{ background: `hsl(${hue} 55% 45%)` }} aria-hidden>
          {letter}
        </span>
      )}
      {isNew && (
        <span className="absolute left-2 top-2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">NEW</span>
      )}
      {game.playCount && (
        <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">{game.playCount} 次游玩</span>
      )}
      <span className="pointer-events-none absolute inset-x-0 bottom-[38px] flex items-center justify-center bg-gradient-to-t from-black/70 to-transparent py-6 opacity-0 transition-opacity group-hover:opacity-100">
        <span className="rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-white">立即游玩 ↗</span>
      </span>
      <span className="block truncate px-3 py-2.5 text-sm font-semibold group-hover:text-accent">{game.name}</span>
    </a>
  );
}

/** 横滑分区（sgames 的 list-section/slider）：标题可点、See all 尾牌、左右箭头滚动。 */
function SectionRow({ title, href, games }: { title: string; href: string; games: GamesCatalogRow[] }) {
  const track = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * 640, behavior: "smooth" });
  return (
    <section className="mt-8" aria-label={title}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">
          <a href={href} className="hover:text-accent">{title} <span aria-hidden>›</span></a>
        </h2>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => scroll(-1)} aria-label="向左滚动" className="h-8 w-8 rounded-control border border-line bg-white text-ink-2 hover:bg-line/40">‹</button>
          <button type="button" onClick={() => scroll(1)} aria-label="向右滚动" className="h-8 w-8 rounded-control border border-line bg-white text-ink-2 hover:bg-line/40">›</button>
        </div>
      </div>
      <div ref={track} className="mt-3 flex snap-x gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {games.map(g => <span key={g.platform + ":" + g.slug} className="w-56 shrink-0 snap-start"><LobbyCard game={g} /></span>)}
        <a href={href} className="flex w-40 shrink-0 snap-start items-center justify-center rounded-xl border border-dashed border-line text-sm font-semibold text-ink-2 hover:border-accent hover:text-accent">
          查看全部 {title} ›
        </a>
      </div>
    </section>
  );
}

export default function Library() {
  const { data } = useLoaderData<typeof loader>();
  const activePlatform = data.query.platform ?? "";
  const activeQ = data.query.q ?? "";
  const activeSort = data.query.sort ?? "";
  const activeNew = data.query.new === "1";
  const activeTag = data.query.tag ?? "";
  const pages = Math.max(1, Math.ceil(data.total / data.ps));
  const page = Math.min(data.page, pages);

  // 门户首页模式：无筛选时按 sgames 首页结构展示分区横滑行（热门 / 新品 / 分类）。
  if (data.home) {
    return (
      <main className="mx-auto max-w-[1300px] px-4 py-8">
        <div className="flex gap-6">
          <aside className="hidden w-44 shrink-0 md:block" aria-label="分类侧栏">
            <CategoryNav activeQ={activeQ} activePlatform={activePlatform} activeSort={activeSort} activeNew={activeNew} activeTag={activeTag} tagCounts={data.tagCounts} />
          </aside>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-black">游戏大厅</h1>
            <p className="mt-1 text-sm text-ink-3">{data.total} 款 H5 小游戏，来自 7 个平台的热门榜单——点卡片直接开玩。</p>

            <form action="/library" method="get" className="mt-5 flex gap-2" role="search">
              <input type="search" name="q" defaultValue={activeQ} placeholder="搜索游戏名称…" className="h-10 flex-1 rounded-control border border-line bg-white px-4 text-sm outline-none focus:border-accent" />
              <button type="submit" className="h-10 rounded-control bg-accent px-5 text-sm font-bold text-white hover:opacity-90">搜索</button>
            </form>

            <div className="mt-3 md:hidden">
              <CategoryNav activeQ={activeQ} activePlatform={activePlatform} activeSort={activeSort} activeNew={activeNew} activeTag={activeTag} tagCounts={data.tagCounts} />
            </div>

            <SectionRow title="热门游玩" href="/library?sort=plays" games={data.home.hot} />
            <SectionRow title="新游戏" href="/library?new=1" games={data.home.fresh} />
            {data.home.sections.map(s => (
              <SectionRow key={s.tag} title={`${TAG_LABEL[s.tag] ?? s.tag}游戏`} href={`/library?tag=${encodeURIComponent(s.tag)}`} games={s.games} />
            ))}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1300px] px-4 py-8">
      <div className="flex gap-6">
        <aside className="hidden w-44 shrink-0 md:block" aria-label="分类侧栏">
          <CategoryNav activeQ={activeQ} activePlatform={activePlatform} activeSort={activeSort} activeNew={activeNew} activeTag={activeTag} tagCounts={data.tagCounts} />
        </aside>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black">游戏大厅</h1>
          <p className="mt-1 text-sm text-ink-3">{data.total} 款 H5 小游戏，来自 7 个平台的热门榜单——点卡片直接开玩。</p>

          <form action="/library" method="get" className="mt-5 flex gap-2" role="search">
            {activePlatform && <input type="hidden" name="platform" value={activePlatform} />}
            <input
              type="search" name="q" defaultValue={activeQ} placeholder="搜索游戏名称…"
              className="h-10 flex-1 rounded-lg border border-line bg-white px-4 text-sm outline-none focus:border-accent"
            />
            <button type="submit" className="h-10 rounded-lg bg-accent px-5 text-sm font-bold text-white hover:opacity-90">搜索</button>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            <a href={chipHref(activeQ ? { q: activeQ } : {})} className={chip(!activePlatform)}>全部</a>
            {data.platforms.map(p => (
              <a key={p.platform} href={chipHref({ ...data.query, platform: p.platform })} className={chip(activePlatform === p.platform)}>
                {PLATFORM_LABEL[p.platform] ?? p.platform}（{p.games}）
              </a>
            ))}
          </div>

          <div className="mt-3 md:hidden">
            <CategoryNav activeQ={activeQ} activePlatform={activePlatform} activeSort={activeSort} activeNew={activeNew} activeTag={activeTag} tagCounts={data.tagCounts} />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {data.games.map(g => <LobbyCard key={g.platform + ":" + g.slug} game={g} />)}
          </div>
          {data.games.length === 0 && (
            <p className="mt-10 text-center text-sm text-ink-3">没有找到匹配的游戏，换个关键词试试。</p>
          )}

          {pages > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-2" aria-label="分页">
              {page > 1 && <a href={chipHref(data.query, page - 1)} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-line/40">上一页</a>}
              <span className="px-2 text-sm text-ink-3">第 {page} / {pages} 页</span>
              {page < pages && <a href={chipHref(data.query, page + 1)} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-line/40">下一页</a>}
            </nav>
          )}
        </div>
      </div>
    </main>
  );
}
