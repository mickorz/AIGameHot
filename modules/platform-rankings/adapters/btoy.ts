// B站 BToy 广场 adapter：官方公开接口（api.bilibili.com/x/toy/plaza/*），无登录态直调可用。
// 榜单：今日推荐（recommend?days=1）、本周必玩（weekly）、游戏分类（category=GAME）。
// 条目带 play_count（游玩次数）——榜单之外的时序指标也能存。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import type { BoardCapture, GameRankEntry } from "../types.ts";

export const BTOY_PLATFORM = "bilibili_btoy";
const API = "https://api.bilibili.com/x/toy/plaza";
const HEADERS = {
  referer: "https://www.bilibili.com/h5/btoy/square/",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36",
};

export const BTOY_DEFAULT_BOARDS: Record<string, { title: string }> = {
  recommend: { title: "BToy 今日推荐" },
  weekly: { title: "BToy 本周必玩" },
  game: { title: "BToy 游戏榜" },
};

interface BtoyItem {
  id: number;
  title: string;
  url: string;
  poster_url?: string;
  play_count?: number;
  user_info?: { name?: string };
}

async function fetchList(path: string): Promise<BtoyItem[]> {
  const res = await guardedFetch(`${API}${path}`, { headers: HEADERS, timeoutMs: 30_000 });
  if (res.status !== 200) throw new Error(`bilibili toy: HTTP ${res.status}`);
  const parsed = JSON.parse(res.text()) as { code: number; data?: { list?: BtoyItem[]; items?: BtoyItem[] } };
  if (parsed.code !== 0) throw new Error(`bilibili toy: code ${parsed.code}`);
  return parsed.data?.list ?? parsed.data?.items ?? [];
}

/** board_key → 接口路径的映射（榜单定义在 ranking_boards，board_key 即这里的键）。 */
const BOARD_SOURCES: Record<string, () => Promise<BtoyItem[]>> = {
  recommend: () => fetchList("/recommend?page=1&days=1"),
  weekly: () => fetchList("/weekly"),
  game: () => fetchList("/category?category=GAME&pn=1&ps=20"),
};

/** 一次采集覆盖 BToy 的全部已启用榜单（各榜单独立接口，逐个调用）。 */
export async function captureBtoyBoards(boards: Array<{ board_key: string }>): Promise<BoardCapture> {
  const capturedAt = new Date();
  const boardsData: Record<string, GameRankEntry[]> = {};
  const errors: string[] = [];
  for (const board of boards) {
    const fetcher = BOARD_SOURCES[board.board_key];
    if (!fetcher) { errors.push(`${board.board_key}: unknown source`); continue; }
    try {
      const items = await fetcher();
      boardsData[board.board_key] = items.map((item, i) => ({
        externalId: String(item.id),
        name: item.title.slice(0, 120),
        rank: i + 1,
        cover: item.poster_url,
        author: item.user_info?.name,
        metrics: { url: item.url, ...(item.play_count !== undefined ? { playCount: item.play_count } : {}) },
      }));
    } catch (error) {
      errors.push(`${board.board_key}: ${String(error instanceof Error ? error.message : error).slice(0, 120)}`);
    }
  }
  if (Object.keys(boardsData).length === 0) throw new Error(`btoy: all boards failed (${errors.join("; ")})`);
  return { platform: BTOY_PLATFORM, boards: boardsData, capturedAt, ...(errors.length ? { partialErrors: errors } : {}) } as BoardCapture & { partialErrors?: string[] };
}
