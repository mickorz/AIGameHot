// 榜单采集的 adapter 注册表：每个 adapter 用一次抓取覆盖它名下的榜单。
// 增加平台 = 新写一个 adapter 函数 + 在这里登记 + boards 表配一行，核心逻辑零改动。
import { capturePlaygamaBoards, PLAYGAMA_DEFAULT_BOARDS, PLAYGAMA_PLATFORM } from "./playgama.ts";
import { captureItchBoards, ITCH_DEFAULT_BOARDS, ITCH_PLATFORM } from "./itch.ts";
import { capturePokiBoards, POKI_DEFAULT_BOARDS, POKI_PLATFORM } from "./poki.ts";
import { captureCrazygamesBoards, CRAZYGAMES_DEFAULT_BOARDS, CRAZYGAMES_PLATFORM } from "./crazygames.ts";
import { captureStudioziverBoards, STUDIOZIVER_DEFAULT_BOARDS, STUDIOZIVER_PLATFORM } from "./studioziver.ts";
import { captureGamestatsBoards, GAMESTATS_DEFAULT_BOARDS, GAMESTATS_PLATFORM } from "./gamestats.ts";
import { captureGamepixBoards, GAMEPIX_DEFAULT_BOARDS, GAMEPIX_PLATFORM } from "./gamepix.ts";
import { captureCoolmathBoards, COOLMATH_DEFAULT_BOARDS, COOLMATH_PLATFORM } from "./coolmath.ts";
import { captureBtoyBoards, BTOY_DEFAULT_BOARDS, BTOY_PLATFORM } from "./btoy.ts";
import type { BoardCapture } from "../types.ts";

type BoardRow = { id: number; platform: string; board_key: string; title: string; adapter: string; config: Record<string, unknown>; enabled: boolean };

type DefaultBoard = { title: string; anchor?: string };
export const ADAPTER_DEFAULT_BOARDS: Array<{ adapter: string; platform: string; boards: Record<string, DefaultBoard>; enabled: boolean }> = [
  { adapter: "playgama_home", platform: PLAYGAMA_PLATFORM, boards: PLAYGAMA_DEFAULT_BOARDS, enabled: true },
  { adapter: "itch_top_sellers", platform: ITCH_PLATFORM, boards: ITCH_DEFAULT_BOARDS, enabled: true },
  // Poki 榜单页是 JS 渲染，经 ego-browser 渲染通道采集（依赖本机 ego lite 已安装并完成 onboarding）。
  { adapter: "poki_popular", platform: POKI_PLATFORM, boards: POKI_DEFAULT_BOARDS, enabled: true },
  { adapter: "crazygames_hot", platform: CRAZYGAMES_PLATFORM, boards: CRAZYGAMES_DEFAULT_BOARDS, enabled: true },
  { adapter: "btoy_plaza", platform: BTOY_PLATFORM, boards: BTOY_DEFAULT_BOARDS, enabled: true },
  { adapter: "studioziver_daily", platform: STUDIOZIVER_PLATFORM, boards: STUDIOZIVER_DEFAULT_BOARDS, enabled: true },
  { adapter: "gamestats_home", platform: GAMESTATS_PLATFORM, boards: GAMESTATS_DEFAULT_BOARDS, enabled: true },
  { adapter: "gamepix_boards", platform: GAMEPIX_PLATFORM, boards: GAMEPIX_DEFAULT_BOARDS, enabled: true },
  { adapter: "coolmath_home", platform: COOLMATH_PLATFORM, boards: COOLMATH_DEFAULT_BOARDS, enabled: true },
];

export async function captureByAdapter(adapter: string, boards: BoardRow[]): Promise<BoardCapture> {
  if (adapter === "playgama_home") {
    const configs: Record<string, { anchor: string }> = {};
    for (const board of boards) configs[board.board_key] = { anchor: String(board.config?.anchor ?? board.title) };
    return capturePlaygamaBoards(configs);
  }
  if (adapter === "itch_top_sellers") {
    if (!boards.some(b => b.board_key === "top_sellers")) throw new Error("itch_top_sellers: no boards configured");
    return captureItchBoards();
  }
  if (adapter === "crazygames_hot") {
    if (!boards.some(b => b.board_key === "hot")) throw new Error("crazygames_hot: no boards configured");
    return captureCrazygamesBoards();
  }
  if (adapter === "gamepix_boards") {
    if (!boards.some(b => b.board_key === "trending")) throw new Error("gamepix_boards: no boards configured");
    return captureGamepixBoards();
  }
  if (adapter === "coolmath_home") {
    if (!boards.some(b => b.board_key === "new")) throw new Error("coolmath_home: no boards configured");
    return captureCoolmathBoards();
  }
  if (adapter === "gamestats_home") {
    if (!boards.some(b => b.board_key === "featured")) throw new Error("gamestats_home: no boards configured");
    return captureGamestatsBoards();
  }
  if (adapter === "studioziver_daily") {
    if (!boards.some(b => b.board_key === "daily_games")) throw new Error("studioziver_daily: no boards configured");
    return captureStudioziverBoards();
  }
  if (adapter === "btoy_plaza") {
    if (!boards.some(b => b.board_key in ({} as Record<string, never>)) && boards.length === 0) throw new Error("btoy_plaza: no boards");
    return captureBtoyBoards(boards);
  }
  if (adapter === "poki_popular") {
    if (!boards.some(b => b.board_key === "popular")) throw new Error("poki_popular: no boards configured");
    return capturePokiBoards();
  }
  throw new Error(`unknown adapter: ${adapter}`);
}
