// /rankings：Playgama 等平台的榜单追踪页。行式榜单卡设计（奖牌 + 封面 + 指标 + 变化徽章），
// 支持按排名 / 变化幅度 / 连续在榜切换排序。数据经 /api/v1/rankings（模块 API）读取。
import { useMemo, useState } from "react";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { useLoaderData } from "react-router";
import type { Route } from "./+types/rankings";
import type { RankingsPage, RankingEntryView } from "@aihot/platform-rankings/api-data";
import { cachedPage, loadOr404 } from "@aihot/web/lib/api.server";

export { pageHeaders as headers } from "@aihot/web/lib/api.server";

export async function loader({ request }: Route.LoaderArgs) {
  const data = await loadOr404<RankingsPage>("/api/v1/rankings", { signal: request.signal });
  return cachedPage(60, { data });
}

export function meta({ loaderData }: Route.MetaArgs) {
  const captured = loaderData?.capturedAt ? `${beijingDate(loaderData.capturedAt)} ${beijingTime(loaderData.capturedAt)}` : "";
  return [
    { title: `游戏平台榜单追踪 · AIGameHot` },
    { name: "description", content: `Playgama 等 H5 游戏平台的 Top / Trending / New 榜单每日快照与排名变化。${captured ? `最新采集：${captured}。` : ""}` },
  ];
}

type SortKey = "rank" | "change" | "streak";

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: "rank", label: "按排名" },
  { key: "change", label: "按变化" },
  { key: "streak", label: "按连续在榜" },
];

/** 排名徽章：前三名奖牌，其余数字。 */
function RankBadge({ rank }: { rank: number }) {
  const medals = ["🥇", "🥈", "🥉"];
  return <span className="w-9 shrink-0 text-center text-base">{medals[rank - 1] ?? <span className="text-ink-3">{rank}</span>}</span>;
}

/** 封面缩略图：有海报用图，无则用首字母色块。 */
/** 封面缩略图：有海报用图，无则用首字母色块。referrerPolicy=no-referrer：B 站等图床有防盗链，
 *  带外站 Referer 会 403，无 Referer 放行（已用 curl 验证）。 */
function Cover({ cover, name }: { cover?: string | null; name: string }) {
  if (cover) return <img src={cover} alt={name} loading="lazy" referrerPolicy="no-referrer" className="h-12 w-16 shrink-0 rounded object-cover" />;
  const letter = name.slice(0, 1).toUpperCase();
  const hue = [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
  return (
    <span
      className="flex h-12 w-16 shrink-0 items-center justify-center rounded text-lg font-black text-white"
      style={{ background: `hsl(${hue} 55% 45%)` }}
      aria-hidden
    >
      {letter}
    </span>
  );
}

function ChangeBadge({ entry }: { entry: RankingEntryView }) {
  const c = entry.change;
  if (!c) return <span className="text-ink-3">—</span>;
  if (c.type === "new") return <span className="rounded-full bg-[#e2f5ea] px-2 py-0.5 text-xs font-semibold text-[#1a9e55]">NEW</span>;
  if (c.type === "out") return <span className="rounded-full bg-[#fdeaea] px-2 py-0.5 text-xs font-semibold text-[#d64545]">跌出</span>;
  if (c.type === "up") return <span className="rounded-full bg-[#e2f5ea] px-2 py-0.5 text-xs font-semibold text-[#1a9e55]">↑{c.amount}{c.from !== undefined && <span className="ml-0.5 opacity-70">自第{c.from}</span>}</span>;
  return <span className="rounded-full bg-[#fdeaea] px-2 py-0.5 text-xs font-semibold text-[#d64545]">↓{c.amount}{c.from !== undefined && <span className="ml-0.5 opacity-70">自第{c.from}</span>}</span>;
}

/** 变化排序权重：新上榜与大幅上升在前，下降在后，无变化垫底。 */
function changeWeight(entry: RankingEntryView): number {
  const c = entry.change;
  if (!c) return 0;
  if (c.type === "new") return 100 + (50 - Math.min(50, entry.rank));
  if (c.type === "up") return 50 + c.amount;
  if (c.type === "down") return c.amount;
  return 0;
}

function BoardSection({ board, history }: { board: RankingsPage["boards"][number]; history: RankingsPage["history"] }) {
  const [sort, setSort] = useState<SortKey>("rank");
  const needsBiliNotice = board.platform === "bilibili_btoy";
  const entries = useMemo(() => {
    const copy = [...board.entries];
    if (sort === "change") copy.sort((a, b) => changeWeight(b) - changeWeight(a));
    if (sort === "streak") copy.sort((a, b) => (b.streakDays ?? 0) - (a.streakDays ?? 0));
    return copy;
  }, [board.entries, sort]);

  const days = history.filter(h => h.boards[board.key]?.length);
  const posOf = new Map<string, number[]>();
  for (const g of board.entries) {
    posOf.set(g.slug, days.map(d => d.boards[board.key]?.find(e => e.slug === g.slug)?.rank ?? null) as number[]);
  }

  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="border-l-4 border-accent pl-2.5 text-lg font-bold">{board.title} <span className="text-sm font-normal text-ink-3">（{board.entries.length} 款 · 更新于 {beijingDate(board.capturedAt).slice(5)} {beijingTime(board.capturedAt)}）</span></h2>
        <div className="flex gap-1" role="group" aria-label="排序方式">
          {SORTS.map(s => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSort(s.key)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${sort === s.key ? "bg-accent text-white" : "bg-line/60 text-ink-2 hover:bg-line"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {needsBiliNotice && (
        <p className="mt-2 text-xs text-ink-3">B 站小游戏需在 B 站客户端或站内环境游玩：直接打开游戏页可能无法加载，可从 B 站 Toy 广场（bilibili.com/h5/btoy/square）站内进入。</p>
      )}
      <p className="mt-2 text-xs text-ink-3">GameStats 板块数据来自 <a href="https://gamestats.appbrain.com/" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">AppBrain Game Stats</a> 的行业聚合（15 个网页游戏门户的每日公开统计），仅作行业参考。</p>
      <div className="mt-3 overflow-hidden rounded-lg border border-line bg-white">
        {entries.map(e => (
          <a
            key={e.slug}
            href={e.url ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center gap-3 border-b border-line/70 px-3 py-2 last:border-b-0 transition-colors ${e.url ? "hover:bg-[#eef1fb]" : ""}`}
            title={e.url ? "打开游戏页面" : undefined}
          >
            <RankBadge rank={e.rank} />
            <Cover cover={e.cover} name={e.name} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{e.name}</div>
              <div className="truncate text-xs text-ink-3">
                {e.author ? `@${e.author}` : e.slug}
                {e.streakDays ? ` · 连续 ${e.streakDays} 天在榜` : ""}
              </div>
            </div>
            <div className="shrink-0"><ChangeBadge entry={e} /></div>
            <div className="hidden w-40 shrink-0 text-right text-xs text-ink-3 sm:block">
              {posOf.get(e.slug)?.map((p, i) => <span key={i} className="ml-1">{p ?? "—"}</span>)}
            </div>
            {e.url && <span aria-hidden className="shrink-0 text-ink-3">↗</span>}
          </a>
        ))}
      </div>
      {days.length > 0 && (
        <div className="mt-1 text-right text-xs text-ink-3">{days.map(d => d.date.slice(5)).join(" / ")} 的快照排名</div>
      )}
    </section>
  );
}

export default function Rankings() {
  const { data } = useLoaderData<typeof loader>();
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8">
      <h1 className="text-2xl font-black">游戏平台榜单追踪</h1>
      <p className="mt-1 text-sm text-ink-3">
        H5 游戏平台的 Top / Trending / New 榜单每日快照与排名变化 · 最新采集
        {data.capturedAt ? `${beijingDate(data.capturedAt)} ${beijingTime(data.capturedAt)}` : ""}（北京时间）
      </p>
      {data.boards.map(board => <BoardSection key={board.key} board={board} history={data.history} />)}
      <p className="mt-8 text-xs text-ink-3">变化列相对上一快照；排序切换只调整当前视图，不改变榜单本身的平台排名。</p>
    </main>
  );
}
