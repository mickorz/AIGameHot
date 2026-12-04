// platform-rankings 的 web 部分：桌面侧栏的榜单入口。
import { IconChart } from "@aihot/web/components/icons";
import { defineWebModule } from "@aihot/web/modules";

export const rankingsWebModule = defineWebModule({
  name: "platform-rankings",
  sidebar: {
    sectionKey: "rankings",
    section: { zh: "榜单", en: "Rankings" },
    items: [
      {
        to: "/rankings",
        label: { zh: "游戏榜单", en: "Game rankings" },
        icon: p => <IconChart {...p} />,
        covers: ["/rankings"],
      },
    ],
  },
});
