// platform-rankings 的 web 部分：桌面侧栏的榜单入口 + Agent 页的榜单 API 面板。
import { useState } from "react";
import { IconChart } from "@aihot/web/components/icons";
import { defineWebModule, type AgentTrack, type AgentPanelProps } from "@aihot/web/modules";

function RankingsApiPanel({ base }: AgentPanelProps) {
  const [recipe, setRecipe] = useState("all");
  const endpoints: Array<{ key: string; label: string; path: string; desc: string }> = [
    { key: "all", label: "全部榜单（当日快照）", path: "/api/v1/rankings", desc: "五个平台六个榜单的完整排名：Trending/Top Growth/New（Playgama）、Top Sellers（itch.io）、Popular（Poki）、HOT（CrazyGames）。每条含 rank/slug/name/change/streakDays。" },
    { key: "games", label: "游戏库大全（270 款）", path: "/api/v1/games?ps=60", desc: "全部已采集游戏的目录。参数：platform（poki/playgama/crazygames/itch/bilibili_btoy）、q（名称搜索）、page/ps（分页）。每条含当前/最佳排名、在榜天数、游玩次数、封面。" },
    { key: "feed", label: "榜单 RSS", path: "/feed/rankings.xml", desc: "每榜每日一条：当日 Top 10 与排名变化摘要（新上榜/上升/下降）。" },
  ];
  const picked = endpoints.find(e => e.key === recipe)!;
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {endpoints.map(e => (
          <button key={e.key} type="button" onClick={() => setRecipe(e.key)} className={`rounded-full px-3 py-1 text-xs font-semibold ${recipe === e.key ? "bg-accent text-white" : "bg-line/60 hover:bg-line"}`}>
            {e.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed">{picked.desc}</p>
      <div className="mt-3 overflow-x-auto rounded-lg bg-[#1a1a2e] p-3 font-mono text-xs text-[#c9d1d9]">
        curl --compressed &apos;{base}{picked.path}&apos;
      </div>
      <p className="mt-2 text-xs text-ink-3">匿名 GET，无需 API Key；响应按 Cache-Control 缓存（约 1 分钟）。数据每日 07:00（北京时间）采集更新。</p>
    </>
  );
}

export const rankingsWebModule = defineWebModule({
  name: "platform-rankings",
  sidebar: {
    sectionKey: "rankings",
    section: { zh: "榜单", en: "Rankings" },
    items: [
      {
        to: "/library",
        label: { zh: "游戏大厅", en: "Game lobby" },
        icon: p => <IconChart {...p} />,
        covers: ["/library"],
      },
      {
        to: "/rankings",
        label: { zh: "游戏榜单", en: "Game rankings" },
        icon: p => <IconChart {...p} />,
        covers: ["/rankings"],
      },
    ],
  },
  agent: async () => ({
    default: {
      tools: [{ name: "aigamehot_get_rankings", does: { zh: "五平台榜单排名与每日变化", en: "Game platform rankings and daily changes" }, ask: { zh: "现在各平台榜单第一名是谁？", en: "Which game tops the boards?" } }],
      tracks: [{
      key: "rankings",
      name: "游戏榜单",
      short: "榜单",
      pitch: { zh: "五个平台榜单的 JSON 接口与 RSS", en: "JSON and RSS for game platform rankings" },
      fit: { zh: "脚本、机器人、数据看板", en: "Scripts, bots and dashboards" },
      icon: p => <IconChart {...p} />,
      Panel: RankingsApiPanel,
    } satisfies AgentTrack],
    },
  }),
});
