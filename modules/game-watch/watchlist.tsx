// /watch：游戏雷达——本周值得关注方向、游戏研究卡片墙、玩法趋势表。
import { useLoaderData } from "react-router";
import type { Route } from "./+types/watchlist";
import type { WatchPageData, DirectionCard, GameCard } from "@aihot/game-watch/watch-data";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { cachedPage, loadOr404 } from "@aihot/web/lib/api.server";

export { pageHeaders as headers } from "@aihot/web/lib/api.server";

export async function loader({ request }: Route.LoaderArgs) {
  const data = await loadOr404<WatchPageData>("/api/v1/watch", { signal: request.signal });
  return cachedPage(300, { data });
}

export function meta() {
  return [
    { title: `游戏雷达 · AIGameHot` },
    { name: "description", content: "发现值得研究的 H5 游戏与正在升温的玩法组合，追踪市场变化，为游戏开发者提供选题依据。" },
  ];
}

const STATUS_LABEL: Record<string, { text: string; cls: string }> = {
  candidate: { text: "新发现", cls: "bg-[#eef1fb] text-ink-2" },
  watching: { text: "持续观察", cls: "bg-[#e2f5ea] text-[#1a9e55]" },
  featured: { text: "重点关注", cls: "bg-accent text-white" },
  cooling: { text: "热度回落", cls: "bg-[#fdeaea] text-[#d64545]" },
  archived: { text: "已归档", cls: "bg-line text-ink-3" },
};

function CoverageBar({ coverage }: { coverage: number }) {
  return (
    <span className="inline-flex items-center gap-1" title={`数据覆盖度 ${Math.round(coverage * 100)}%：分数基于已掌握的维度`}>
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-line">
        <span className="block h-full bg-accent" style={{ width: `${Math.min(100, Math.round(coverage * 100))}%` }} />
      </span>
      <span className="text-xs text-ink-3">{Math.round(coverage * 100)}%</span>
    </span>
  );
}

function DirectionCardView({ d }: { d: DirectionCard }) {
  const isTrend = d.kind === "trend";
  return (
    <section className={`rounded-xl border p-4 ${isTrend ? "border-accent/40 bg-[#f6f8ff]" : "border-line bg-white"}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-bold">{d.title}</h3>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${isTrend ? "bg-accent text-white" : "bg-line/60 text-ink-2"}`}>
          {isTrend ? "趋势方向" : "单游戏信号"}
        </span>
      </div>
      <p className="mt-1 text-xs text-ink-3">{d.note}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {d.genre && <span className="rounded bg-[#eef1fb] px-2 py-0.5 text-xs font-semibold">{d.genre}</span>}
        {d.mechanics.map(m => <span key={m} className="rounded bg-[#e2f5ea] px-2 py-0.5 text-xs text-[#1a9e55]">{m}</span>)}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
        <div><dt className="text-ink-3">证明游戏</dt><dd className="font-bold">{d.marketValidGames}</dd></div>
        <div><dt className="text-ink-3">增长中</dt><dd className="font-bold text-[#1a9e55]">{d.growingGames}</dd></div>
        <div><dt className="text-ink-3">平台覆盖</dt><dd className="font-bold">{d.platforms}</dd></div>
      </dl>
      <ul className="mt-3 space-y-1 text-sm">
        {d.games.map(g => (
          <li key={g.name} className="flex items-center justify-between gap-2">
            <span className="truncate">{g.name}</span>
            <span className="shrink-0 text-xs text-ink-3">{g.platform} · 市场 {g.marketScore ?? "—"}</span>
          </li>
        ))}
      </ul>
      {d.mvpSuggestion && (
        <p className="mt-3 rounded-lg bg-[#eef1fb] p-2.5 text-xs leading-relaxed">
          <b className="text-accent">MVP 建议</b>：{d.mvpSuggestion}
        </p>
      )}
    </section>
  );
}

function GameCardView({ g }: { g: GameCard }) {
  const status = STATUS_LABEL[g.status] ?? STATUS_LABEL.candidate!;
  const letter = g.name.slice(0, 1).toUpperCase();
  const hue = [...g.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360;
  return (
    <a
      href={g.url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex gap-3 rounded-xl border border-line bg-white p-3 transition-shadow ${g.url ? "hover:shadow-md" : ""}`}
      title={g.url ? "打开游戏页面" : undefined}
    >
      {g.cover ? (
        <img src={g.cover} alt={g.name} loading="lazy" referrerPolicy="no-referrer" className="h-20 w-28 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="flex h-20 w-28 shrink-0 items-center justify-center rounded-lg text-3xl font-black text-white" style={{ background: `hsl(${hue} 55% 45%)` }} aria-hidden>{letter}</span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate font-bold">{g.name}</h3>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${status.cls}`}>{g.pinned ? "置顶" : status.text}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          {g.platforms.map(p => <span key={p} className="rounded bg-[#eef1fb] px-1.5 py-0.5">{p}</span>)}
          {g.sessionType && g.sessionType !== "unknown" && <span>{g.sessionType === "short_session" ? "短局" : g.sessionType === "long_session" ? "长局" : "持续"}</span>}
        </div>
        {g.mechanics.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {g.mechanics.map(m => <span key={m} className="rounded bg-[#e2f5ea] px-1.5 py-0.5 text-xs text-[#1a9e55]">{m}</span>)}
          </div>
        )}
        <div className="mt-2 flex items-center gap-3 text-xs">
          {g.watchScore !== null && <span className="font-bold text-accent">关注 {g.watchScore}</span>}
          <CoverageBar coverage={g.coverage} />
        </div>
        {g.mvpSuggestion && <p className="mt-2 line-clamp-2 text-xs text-ink-2">{g.mvpSuggestion}</p>}
        {g.risks.length > 0 && <p className="mt-1 line-clamp-1 text-xs text-ink-3">风险：{g.risks.join("；")}</p>}
      </div>
      {g.url && <span aria-hidden className="self-start shrink-0 text-ink-3">↗</span>}
    </a>
  );
}

export default function Watchlist() {
  const { data } = useLoaderData<typeof loader>();
  const pick = data.dailyRecommendation;
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8">
      <h1 className="text-2xl font-black">游戏雷达</h1>
      <p className="mt-1 text-sm text-ink-3">
        发现值得研究的游戏与正在升温的玩法组合 · 关注 {data.stats.games} 款 · 趋势组合 {data.stats.trendRows} 个 ·
        生成于 {beijingDate(data.generatedAt)} {beijingTime(data.generatedAt)}（北京时间）
      </p>

      {pick && pick.pickType !== "none" && (
        <section className="mt-6 rounded-xl border-2 border-accent/40 bg-[#f6f8ff] p-5" aria-label="今日游戏推荐">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold tracking-wide text-white">DAILY PICK</span>
            <span className="text-xs text-ink-3">{pick.date} · 每日更新</span>
          </div>
          <h2 className="mt-2 text-xl font-black">今日游戏推荐</h2>
          <div className="mt-4 flex gap-4">
            {pick.cover && <img src={pick.cover} alt={pick.name ?? ""} referrerPolicy="no-referrer" className="h-28 w-40 shrink-0 rounded-lg object-cover" />}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold">{pick.name}</span>
                <span className="rounded-full bg-[#e2f5ea] px-2 py-0.5 text-xs font-semibold text-[#1a9e55]">单游戏研究推荐</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {pick.platform && <span className="rounded bg-[#eef1fb] px-1.5 py-0.5 text-xs">{pick.platform}</span>}
                {pick.mechanics.map(m => <span key={m} className="rounded bg-[#e2f5ea] px-1.5 py-0.5 text-xs text-[#1a9e55]">{m}</span>)}
              </div>
              <dl className="mt-2 grid grid-cols-4 gap-2 text-center text-xs">
                <div><dt className="text-ink-3">市场表现</dt><dd className="font-bold">{pick.marketScore ?? "—"}</dd></div>
                <div><dt className="text-ink-3">研究价值</dt><dd className="font-bold">{pick.researchScore ?? "—"}</dd></div>
                <div><dt className="text-ink-3">开发适配</dt><dd className="font-bold">{pick.devScore ?? "—"}</dd></div>
                <div><dt className="text-ink-3">关注指数</dt><dd className="font-bold">{pick.watchScore ?? "—"}</dd></div>
              </dl>
              {pick.url && (
                <a href={pick.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block rounded bg-accent px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90">
                  查看游戏 ↗
                </a>
              )}
            </div>
          </div>
          {pick.reasons.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-bold">为什么今天推荐？</h3>
              <ul className="mt-1.5 space-y-1 text-sm">
                {pick.reasons.map(r => <li key={r.key}>· {r.value}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}


      {data.directions.length > 0 ? (
        <>
          <h2 className="mt-8 border-l-4 border-accent pl-2.5 text-lg font-bold">本周值得关注方向</h2>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.directions.map((d, i) => <DirectionCardView key={d.title + i} d={d} />)}
          </div>
        </>
      ) : (
        <p className="mt-8 rounded-lg border border-dashed border-line p-6 text-center text-sm text-ink-3">
          数据积累中：还没有玩法组合达到趋势门槛（至少 3 款独立游戏有市场信号）。榜单快照、评分与画像每天自动更新，随着数据积累方向会自动出现。
        </p>
      )}

      {data.games.length > 0 && (
        <>
          <h2 className="mt-10 border-l-4 border-accent pl-2.5 text-lg font-bold">游戏研究卡片</h2>
          <p className="mt-1 text-xs text-ink-3">按关注指数排序；覆盖度条 = 分数基于多少有效维度（低覆盖 = 暂定分，不宜直接采信）。</p>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {data.games.map(g => <GameCardView key={g.gameId} g={g} />)}
          </div>
        </>
      )}

      {data.trends.length > 0 && (
        <>
          <h2 className="mt-10 border-l-4 border-accent pl-2.5 text-lg font-bold">玩法趋势（全部组合）</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse bg-white text-sm">
              <thead>
                <tr>
                  {["品类 × 机制", "游戏数", "有效市场", "增长中", "平台", "状态"].map(h => (
                    <th key={h} className="border border-line bg-[#eef1fb] px-3 py-2 text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.trends.map(t => (
                  <tr key={t.genreKey + t.mechanicsKey}>
                    <td className="border border-line px-3 py-1.5 font-semibold">{t.genreKey} × {t.mechanicsKey || "—"}</td>
                    <td className="border border-line px-3 py-1.5">{t.gameCount}</td>
                    <td className="border border-line px-3 py-1.5">{t.marketValidGameCount}</td>
                    <td className="border border-line px-3 py-1.5 text-[#1a9e55]">{t.growingGameCount}</td>
                    <td className="border border-line px-3 py-1.5">{t.platformCount}</td>
                    <td className="border border-line px-3 py-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${t.trendStatus === "insufficient_data" ? "bg-line/60 text-ink-3" : "bg-accent text-white"}`}>
                        {t.trendStatus === "insufficient_data" ? "数据不足" : t.trendStatus === "trend_candidate" ? "趋势候选" : t.trendStatus === "emerging" ? "多游戏增长" : "跨平台增长"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="mt-8 text-xs text-ink-3">
        门槛规则：玩法组合需至少 3 款独立游戏有市场信号才成趋势候选、至少 2 款增长才标记升温、单款爆款不构成趋势；
        游戏可行性为 AI 基于公开资料的评估（无试玩数据时如实标注 unknown），不构成开发工时承诺。
      </p>
    </main>
  );
}
