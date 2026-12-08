// platform-rankings 的共享类型：adapter 输出契约与变化计算的数据形状。
// 所有平台的解析器（adapters/）都把平台数据转成这里的结构；增加平台不改变化计算逻辑。

/** 一个榜单条目：解析器从平台页面按展示顺序提取的游戏排名。 */
export interface GameRankEntry {
  /** 平台内的稳定标识（如 /game/<slug> 的 slug），不用名称识别游戏。 */
  externalId: string;
  /** 最初观察到的游戏名，可能随平台改名更新。 */
  name: string;
  /** 1 起始的排名。 */
  rank: number;
  /** 游戏封面缩略图地址（有则榜单行展示封面）。 */
  cover?: string;
  /** 作者/开发商名（BToy 等平台提供）。 */
  author?: string;
  /** 平台提供的原始指标（游玩数、评分等），没有就不带。 */
  metrics?: Record<string, number | string>;
  /** 平台原始分类标签（榜单页能顺带提取时带上，如 itch 的 game_genre；详情页补全走 tags.ts）。 */
  tags?: string[];
}

/** 一次采集某平台全部榜单的结果：一个 adapter 调用可能覆盖同页面的多个榜单。 */
export interface BoardCapture {
  platform: string;
  /** boardKey → 该榜的有序条目；解析不出条目的榜单不出现在这里（不生成空快照）。 */
  boards: Record<string, GameRankEntry[]>;
  capturedAt: Date;
  /** 抓取到的原始 HTML（存档与排查用）。 */
  rawHtml?: string;
}

/** 变化计算的一行结果（写入 ranking_changes 前的形状）。 */
export interface RankChange {
  gameId: number;
  previousRank: number | null;
  currentRank: number;
  changeType: "new" | "up" | "down" | "out";
  changeAmount: number;
  streakDays: number | null;
}

/** 变化计算的输入条目：库里 ranking_entries 的最小投影。 */
export interface RankedGame {
  gameId: number;
  rank: number;
}
