// /rankings：Playgama 等平台的榜单追踪页。数据经 /api/v1/rankings（模块 API）读取。
import { useLoaderData } from "react-router";
import type { Route } from "./+types/rankings";
import type { RankingsPage } from "@aihot/platform-rankings/api-data";
import { cachedPage, loadOr404 } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";

export { pageHeaders as headers } from "@aihot/web/lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

export async function loader({ request }: Route.LoaderArgs) {
  const data = await loadOr404<RankingsPage>("/api/v1/rankings", { signal: request.signal });
  return cachedPage(60, { data });
}

export function meta({ loaderData }: Route.MetaArgs) {
  const captured = loaderData?.capturedAt ? new Date(loaderData.capturedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }) : "";
  return [
    { title: `游戏平台榜单追踪 · AIGameHot` },
    { name: "description", content: `Playgama 等 H5 游戏平台的 Top / Trending / New 榜单每日快照与排名变化。${captured ? `最新采集：${captured}。` : ""}` },
  ];
}

type Change = { type: "new" | "up" | "down" | "out"; amount: number; from?: number };

function ChangeBadge({ change }: { change: Change | null }) {
  if (!change) return <span className="text-ink-3">—</span>;
  if (change.type === "new") return <span className="rounded-full bg-[#e2f5ea] px-2 py-0.5 text-xs font-semibold text-[#1a9e55]">NEW</span>;
  if (change.type === "out") return <span className="rounded-full bg-[#fdeaea] px-2 py-0.5 text-xs font-semibold text-[#d64545]">跌出</span>;
  if (change.type === "up") return <span className="rounded-full bg-[#e2f5ea] px-2 py-0.5 text-xs font-semibold text-[#1a9e55]">↑{change.amount}<span className="ml-0.5 opacity-70">{change.from}</span></span>;
  return <span className="rounded-full bg-[#fdeaea] px-2 py-0.5 text-xs font-semibold text-[#d64545]">↓{change.amount}<span className="ml-0.5 opacity-70">{change.from}</span></span>;
}

function BoardTable({ board, history }: { board: RankingsPage["boards"][number]; history: RankingsPage["history"] }) {
  const bySlug = new Map(history.map(h => [h.capturedAt + h.date, h.boards[board.key] ?? []]));
  const days = history.filter(h => h.boards[board.key]?.length);
  const positionOf = (day: ReturnType<typeof bySlug.get>, slug: string) => day?.find(e => e.slug === slug)?.rank;
  return (
    <section className="mt-10">
      <h2 className="border-l-4 border-accent pl-2.5 text-lg font-bold">{board.title} <span className="text-sm font-normal text-ink-3">（{board.entries.length} 款）</span></h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse bg-white text-sm">
          <thead>
            <tr>
              <th className="border border-[#e3e5ee] bg-[#eef1fb] px-3 py-2 text-left">#</th>
              <th className="border border-[#e3e5ee] bg-[#eef1fb] px-3 py-2 text-left">游戏</th>
              {days.map(d => <th key={d.date + d.capturedAt} className="border border-[#e3e5ee] bg-[#eef1fb] px-3 py-2 text-left">{d.date.slice(5)}</th>)}
              <th className="border border-[#e3e5ee] bg-[#eef1fb] px-3 py-2 text-left">变化</th>
              <th className="border border-[#e3e5ee] bg-[#eef1fb] px-3 py-2 text-left">连续在榜</th>
            </tr>
          </thead>
          <tbody>
            {board.entries.map(e => (
              <tr key={e.slug}>
                <td className="border border-[#e3e5ee] px-3 py-1.5 text-center font-bold text-accent">{e.rank}</td>
                <td className="border border-[#e3e5ee] px-3 py-1.5">{e.name}</td>
                {days.map(d => {
                  const rank = positionOf(bySlug.get(d.date + d.capturedAt), e.slug);
                  return <td key={d.date + d.capturedAt} className="border border-[#e3e5ee] px-3 py-1.5">{rank ?? "—"}</td>;
                })}
                <td className="border border-[#e3e5ee] px-3 py-1.5"><ChangeBadge change={e.change} /></td>
                <td className="border border-[#e3e5ee] px-3 py-1.5 text-center">{e.streakDays ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
        {data.capturedAt ? new Date(data.capturedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }) : ""}（北京时间）· 数据来源 {data.platform}
      </p>
      {data.boards.map(board => <BoardTable key={board.key} board={board} history={data.history} />)}
      <p className="mt-8 text-xs text-ink-3">变化列相对上一快照；位置历史列每日快照的排名（每日 07:00 采集）。</p>
    </main>
  );
}
