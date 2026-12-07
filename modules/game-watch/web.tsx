// game-watch 的 web 部分：桌面侧栏的机会雷达入口 + Agent 页的方向雷达 API 面板。
import { useState } from "react";
import { IconSparkles } from "@aihot/web/components/icons";
import { defineWebModule, type AgentTrack, type AgentPanelProps } from "@aihot/web/modules";

function WatchApiPanel({ base }: AgentPanelProps) {
  const [recipe, setRecipe] = useState("watch");
  const endpoints: Array<{ key: string; label: string; path: string; desc: string }> = [
    { key: "watch", label: "本周开发方向", path: "/api/v1/watch", desc: "Game Watch 的聚合视图：本周值得关注的玩法方向（趋势组合与单游戏信号）、游戏研究卡片（关注指数/覆盖度/机制/MVP 建议）、玩法趋势表与门槛说明。" },
    { key: "rankings", label: "榜单快照", path: "/api/v1/rankings", desc: "五平台六榜单的完整排名（同 /api/v1/rankings），方向推荐的数据来源。" },
    { key: "feed", label: "方向 RSS", path: "/api/v1/watch 尚无独立 RSS；榜单变化见 /feed/rankings.xml", desc: "" },
  ];
  const picked = endpoints.find(e => e.key === recipe)!;
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {endpoints.slice(0, 2).map(e => (
          <button key={e.key} type="button" onClick={() => setRecipe(e.key)} className={`rounded-full px-3 py-1 text-xs font-semibold ${recipe === e.key ? "bg-accent text-white" : "bg-line/60 hover:bg-line"}`}>
            {e.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed">{picked.desc}</p>
      <div className="mt-3 overflow-x-auto rounded-lg bg-[#1a1a2e] p-3 font-mono text-xs text-[#c9d1d9]">
        curl --compressed &apos;{base}{picked.path}&apos;
      </div>
      <p className="mt-2 text-xs text-ink-3">匿名 GET，无需 API Key；数据每日自动更新（榜单 07:00、评分 08:00、画像 08:30、趋势 09:30，北京时间）。</p>
    </>
  );
}

export const gameWatchWebModule = defineWebModule({
  name: "game-watch",
  sidebar: {
    sectionKey: "rankings",
    section: { zh: "榜单", en: "Rankings" },
    items: [
      {
        to: "/watch",
        label: { zh: "游戏雷达", en: "Game radar" },
        icon: p => <IconSparkles {...p} />,
        covers: ["/watch"],
      },
    ],
  },
  agent: async () => ({
    default: {
      tools: [{ name: "aigamehot_get_watch_directions", does: { zh: "本周值得关注的玩法方向与 MVP 建议", en: "This week's gameplay directions and MVP suggestions" }, ask: { zh: "最近什么玩法在升温？", en: "What gameplay is trending?" } }],
      tracks: [{
      key: "watch-directions",
      name: "方向雷达",
      short: "雷达",
      pitch: { zh: "本周开发方向与游戏研究卡的 JSON 接口", en: "JSON for weekly directions and research cards" },
      fit: { zh: "选题工具、趋势看板、Agent 选题助手", en: "Idea tools, trend dashboards, agent assistants" },
      icon: p => <IconSparkles {...p} />,
      Panel: WatchApiPanel,
    } satisfies AgentTrack],
    },
  }),
});
