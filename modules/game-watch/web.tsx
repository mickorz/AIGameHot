// game-watch 的 web 部分：桌面侧栏的机会雷达入口。
import { IconSparkles } from "@aihot/web/components/icons";
import { defineWebModule } from "@aihot/web/modules";

export const gameWatchWebModule = defineWebModule({
  name: "game-watch",
  sidebar: {
    sectionKey: "rankings",
    section: { zh: "榜单", en: "Rankings" },
    items: [
      {
        to: "/watch",
        label: { zh: "游戏机会雷达", en: "Game opportunity radar" },
        icon: p => <IconSparkles {...p} />,
        covers: ["/watch"],
      },
    ],
  },
});
