// game-watch 的 web 部分：桌面侧栏的机会雷达入口 + Agent 页的方向雷达 API 面板。
import { useState } from "react";
import { IconSparkles } from "@aihot/web/components/icons";
import { defineWebModule, type AgentTrack, type AgentPanelProps } from "@aihot/web/modules";
import { useT } from "@aihot/web/lib/i18n";
import { L, zh } from "@aihot/contracts/i18n";

function WatchApiPanel({ base }: AgentPanelProps) {
  const [recipe, setRecipe] = useState("watch");
  const t = useT();
  const endpoints = [
    { key: "watch", label: L("本周开发方向", "This week's directions"), path: "/api/v1/watch", desc: L("Game Watch 的聚合视图：本周值得关注的玩法方向（趋势组合与单游戏信号）、游戏研究卡片（关注指数/覆盖度/机制/MVP 建议）、玩法趋势表与门槛说明。", "Game Watch's aggregate view: weekly gameplay directions (trend combos and single-game signals), research cards (watch score, coverage, mechanics, MVP advice), trend table and thresholds.") },
    { key: "rankings", label: L("榜单快照", "Board snapshots"), path: "/api/v1/rankings", desc: L("各平台榜单的完整排名（同 /api/v1/rankings），方向推荐的数据来源。", "Full board rankings (same as /api/v1/rankings) — the data source behind direction picks.") },
    { key: "feed", label: L("榜单 RSS", "Rankings RSS"), path: "/feed/rankings.xml", desc: L("榜单每日快照的 RSS 摘要。", "Daily RSS summary of board snapshots.") },
  ];
  const picked = endpoints.find(e => e.key === recipe)!;
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {endpoints.slice(0, 2).map(e => (
          <button key={e.key} type="button" onClick={() => setRecipe(e.key)} className={`rounded-full px-3 py-1 text-xs font-semibold ${recipe === e.key ? "bg-accent text-white" : "bg-line/60 hover:bg-line"}`}>
            {t(e.label)}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed">{t(picked.desc)}</p>
      <div className="mt-3 overflow-x-auto rounded-control bg-[#1a1a2e] p-3 font-mono text-xs text-[#c9d1d9]">
        curl --compressed &apos;{base}{picked.path}&apos;
      </div>
      <p className="mt-2 text-xs text-ink-3">{t("匿名 GET，无需 API Key；数据每日自动更新（北京时间 07:00 采集、08:00 评分、08:30 画像、09:30 趋势）。", "Anonymous GET, no API key; updates daily (07:00 capture, 08:00 scoring, 08:30 profiles, 09:30 trends, Beijing time).")}</p>
    </>
  );
}

export const gameWatchWebModule = defineWebModule({
  name: "game-watch",
  sidebar: {
    sectionKey: "rankings",
    section: L("榜单", "Rankings"),
    items: [
      {
        to: "/watch",
        label: L("游戏雷达", "Game radar"),
        icon: p => <IconSparkles {...p} />,
        covers: ["/watch"],
      },
    ],
  },
  agent: async () => ({
    default: {
      tools: [{ name: "aigamehot_get_watch_directions", does: L("本周值得关注的玩法方向与 MVP 建议", "This week's gameplay directions and MVP suggestions"), ask: L("最近什么玩法在升温？", "What gameplay is trending?") }],
      tracks: [{
      key: "watch-directions",
      name: zh("方向雷达"),
      short: zh("雷达"),
      pitch: L("本周开发方向与游戏研究卡的 JSON 接口", "JSON for weekly directions and research cards"),
      fit: L("选题工具、趋势看板、Agent 选题助手", "Idea tools, trend dashboards, agent assistants"),
      icon: p => <IconSparkles {...p} />,
      Panel: WatchApiPanel,
    } satisfies AgentTrack],
    },
  }),
});
