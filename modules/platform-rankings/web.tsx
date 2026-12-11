// platform-rankings 的 web 部分：桌面侧栏的榜单入口 + Agent 页的榜单 API 面板。
import { useState } from "react";
import { IconChart } from "@aihot/web/components/icons";
import { defineWebModule, type AgentTrack, type AgentPanelProps } from "@aihot/web/modules";
import { useT } from "@aihot/web/lib/i18n";
import { L, zh } from "@aihot/contracts/i18n";

function RankingsApiPanel({ base }: AgentPanelProps) {
  const [recipe, setRecipe] = useState("all");
  const t = useT();
  const endpoints = [
    { key: "all", label: L("全部榜单（当日快照）", "All boards (today's snapshot)"), path: "/api/v1/rankings", desc: L("五个平台十个榜单的完整排名与每日变化（新上榜/上升/下降/连续在榜）。", "Full rankings across ten boards on seven platforms with daily changes (new/up/down/streak).") },
    { key: "games", label: L("游戏库大全", "Game catalog"), path: "/api/v1/games?ps=60", desc: L("全部已采集游戏的目录。参数：platform、q（名称搜索）、sort（plays/rank）、new（1=在榜不超 7 天）、tag（分类）、page/ps。", "Full game catalog. Params: platform, q (name search), sort (plays/rank), new (1 = on board 7 days or less), tag, page/ps.") },
    { key: "feed", label: L("榜单 RSS", "Rankings RSS"), path: "/feed/rankings.xml", desc: L("每榜每日一条：当日 Top 10 与排名变化摘要。", "One item per board per day: top 10 and change summary.") },
  ];
  const picked = endpoints.find(e => e.key === recipe)!;
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {endpoints.map(e => (
          <button key={e.key} type="button" onClick={() => setRecipe(e.key)} className={`rounded-full px-3 py-1 text-xs font-semibold ${recipe === e.key ? "bg-accent text-white" : "bg-line/60 hover:bg-line"}`}>
            {t(e.label)}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed">{t(picked.desc)}</p>
      <div className="mt-3 overflow-x-auto rounded-control bg-[#1a1a2e] p-3 font-mono text-xs text-[#c9d1d9]">
        curl --compressed &apos;{base}{picked.path}&apos;
      </div>
      <p className="mt-2 text-xs text-ink-3">{t("匿名 GET，无需 API Key；数据每日 07:00（北京时间）采集更新。", "Anonymous GET, no API key; data updates daily at 07:00 Beijing time.")}</p>
    </>
  );
}

export const rankingsWebModule = defineWebModule({
  name: "platform-rankings",
  sidebar: {
    sectionKey: "rankings",
    section: L("榜单", "Rankings"),
    items: [
      {
        to: "/library",
        label: L("游戏大厅", "Game lobby"),
        icon: p => <IconChart {...p} />,
        covers: ["/library"],
        // 大厅首页的 client 导航在部分环境下挂起（.data 流式响应与 prefetch 缓存交互），整页加载保可达。
        reloadDocument: true,
      },
      {
        to: "/rankings",
        label: L("游戏榜单", "Game rankings"),
        icon: p => <IconChart {...p} />,
        covers: ["/rankings"],
      },
    ],
  },
  agent: async () => ({
    default: {
      tools: [{ name: "aigamehot_get_rankings", does: L("五平台榜单排名与每日变化", "Game platform rankings and daily changes"), ask: L("现在各平台榜单第一名是谁？", "Which game tops the boards?") }],
      tracks: [{
      key: "rankings",
      name: zh("游戏榜单"),
      short: zh("榜单"),
      pitch: L("五个平台榜单的 JSON 接口与 RSS", "JSON and RSS for game platform rankings"),
      fit: L("脚本、机器人、数据看板", "Scripts, bots and dashboards"),
      icon: p => <IconChart {...p} />,
      Panel: RankingsApiPanel,
    } satisfies AgentTrack],
    },
  }),
});
