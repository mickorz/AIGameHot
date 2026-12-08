// 游戏分类标签补全：榜单页带不出分类的平台（Playgama/Poki/CrazyGames），逐个抓游戏详情页
// 提取官方分类，归一化后写回 platform_games.tags。
// 策略（设计文档：dev-docs/todos/2026-12-08-游戏大厅后续升级需求.md 需求 1）：
// - 只处理「tags 为空且 url 非空」的游戏，每天一轮；首轮全量，之后每天只补新游戏，请求量小。
// - 三个平台的详情页都是 SSR（HTTP 直抓，无需 ego-browser）。
// - 抓不到/解析不出就写入占位标签 ["none"]，避免每天重复请求同一批失败页（可人工清理重跑）。
// - 标签归一化到统一词表：game-watch taxonomy 的一级品类 + H5 常用标签；映射不到存小写原文。
import { guardedFetch } from "@aihot/backend/lib/http-fetch";
import { sql } from "@aihot/backend/db";

// 品类词表与 game-watch taxonomy/genres.ts 的 GENRES 保持对齐（各模块独立维护，改词表时两边同步），
// 避免平台排行榜模块反向依赖 Game Watch。
const GENRES = ["Puzzle", "Casual", "Action", "Simulation", "Arcade", "Strategy", "Sports", "Racing", "Trivia", "Word"] as const;
const GENRE_ALIASES: Readonly<Record<string, string>> = {
  puzzle: "Puzzle", brain: "Puzzle", "brain game": "Puzzle", logic: "Puzzle", 益智: "Puzzle", 脑力: "Puzzle",
  casual: "Casual", hypercasual: "Casual", 超休闲: "Casual", 休闲: "Casual",
  action: "Action", 动作: "Action", survival: "Action", 生存: "Action", roguelike: "Action", platformer: "Action", platform: "Action", "platform game": "Action", shooter: "Action", shooting: "Action", shoot: "Action", 射击: "Action", fps: "Action",
  simulation: "Simulation", sim: "Simulation", 模拟: "Simulation", tycoon: "Simulation", 经营: "Simulation", farming: "Simulation",
  arcade: "Arcade", endless: "Arcade", 跳跃: "Arcade",
  strategy: "Strategy", tower: "Strategy", towerdefense: "Strategy", "tower-defense": "Strategy", td: "Strategy", 策略: "Strategy", defense: "Strategy",
  sports: "Sports", sport: "Sports", 运动: "Sports", basketball: "Sports", football: "Sports", soccer: "Sports",
  racing: "Racing", racinggame: "Racing", driving: "Racing", 赛车: "Racing", parking: "Racing",
  trivia: "Trivia", quiz: "Trivia",
  word: "Word", 文字: "Word",
};

/** 每轮最多补全的游戏数（首轮全量时分批跑，避免单轮请求过多）。 */
const MAX_PER_RUN = 120;
/** 详情页请求超时。 */
const FETCH_TIMEOUT = 20_000;

/** 统一词表：一级品类（GENRES）之外，H5 平台常见且侧栏需要的标签白名单（输出为标准写法）。 */
const EXTRA_LABELS: Readonly<Record<string, string>> = {
  "idle": "Idle", 放置: "Idle", "clicker": "Clicker", 点击: "Clicker",
  "merge": "Merge", 消除: "Merge", "match": "Match", "match3": "Match", 三消: "Match", "match-3": "Match",
  "runner": "Runner", 跑酷: "Runner", parkour: "Runner",
  "sandbox": "Sandbox", 沙盒: "Sandbox",
  "io": ".io", "io games": ".io", ".io games": ".io", "dot io": ".io", "io 对战": ".io",
  "multiplayer": "Multiplayer", 多人: "Multiplayer", "local multiplayer": "双人", "1 player": "单人", "single player": "单人",
  "2player": "双人", "2-player": "双人", "two player": "双人", "for two": "双人", 双人: "双人",
  "horror": "Horror", 恐怖: "Horror",
  "dress": "Dress-up", "dress up": "Dress-up", "dressup": "Dress-up", 换装: "Dress-up", 化妆: "Dress-up",
  "cooking": "Cooking", cook: "Cooking", 烹饪: "Cooking",
  "chess": "棋牌", 棋牌: "棋牌", 棋牌游戏: "棋牌", board: "棋牌", boardgame: "棋牌", "board games": "棋牌", "board game": "棋牌",
  "minecraft": "Minecraft", craft: "Crafting", crafting: "Crafting",
  "drawing": "Drawing", draw: "Drawing", 绘画: "Drawing", painting: "Drawing",
  "hidden object": "Hidden Object", hiding: "Hidden Object",
  "skill": "Skill", physics: "Physics", 物理: "Physics",
  stickman: "Stickman", fireboy: "Stickman", watergirl: "Stickman",
  "girls": "女生", 女生: "女生", "for girls": "女生", boys: "男生",
  "arcade": "Arcade", "casual": "Casual", "puzzle": "Puzzle", "simulation": "Simulation", "adventure": "Adventure", "action": "Action",
};

/** 品类归一化：命中词表返回标准写法；映射不到返回 null。 */
function normalizeGenre(text: string): string | null {
  const key = text.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if ((GENRES as readonly string[]).includes(key)) return (GENRES as readonly string[]).find(g => g.toLowerCase() === key) ?? null;
  return GENRE_ALIASES[key] ?? null;
}

/** 平台原始标签 → 统一标签。命中品类词表用标准写法；命中白名单用白名单写法；否则小写原文（保留数据，侧栏不展示）。 */
export function normalizeTag(raw: string): string | null {
  // 平台分类常带 " Game(s)" 尾缀（Poki: "Brain Games"、CrazyGames: "Clicker Game"），剥掉再归一。
  const text = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/\s+games?$/, "");
  if (!text) return null;
  const genre = normalizeGenre(text);
  if (genre) return genre;
  const extra = EXTRA_LABELS[text];
  if (extra) return extra;
  return null; // 词表外的噪声词（New/3D/Games For Pc 之类）直接丢弃，不占标签名额
}

/** 平台原始标签数组 → 去重后的统一标签（最多 4 个）。 */
export function normalizeTags(raws: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of raws) {
    const tag = normalizeTag(raw);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= 4) break;
  }
  return out;
}

/** Playgama 详情页：JSON-LD 的 genre 数组（如 ["Simulation","3D","Minecraft",...]）。 */
export function parsePlaygamaTags(html: string): string[] {
  const m = html.match(/"genre":\[([^\]]*)\]/);
  if (!m) return [];
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
}

/** Poki 详情页：JSON-LD 的 applicationSubCategory（单个，中文如 "棋牌游戏"）。 */
export function parsePokiTags(html: string): string[] {
  const m = html.match(/"applicationSubCategory":\s*"([^"]+)"/);
  return m ? [m[1]] : [];
}

/** CrazyGames 详情页：applicationSubCategory + /c/ 标签链接文本。 */
export function parseCrazygamesTags(html: string): string[] {
  const out: string[] = [];
  const sub = html.match(/"applicationSubCategory":\s*"([^"]+)"/);
  if (sub) out.push(sub[1]);
  for (const m of html.matchAll(/href="https:\/\/www\.crazygames\.com\/c\/[a-z-]+"[^>]*>([^<]{1,30})</g)) {
    out.push(m[1].trim());
  }
  return out;
}

interface TagSource { host: string; parse: (html: string) => string[] }

const TAG_SOURCES: Record<string, TagSource> = {
  playgama: { host: "playgama.com", parse: parsePlaygamaTags },
  poki: { host: "poki.com", parse: parsePokiTags },
  crazygames: { host: "www.crazygames.com", parse: parseCrazygamesTags },
};

/** 单轮补全：取一批无标签且有链接的游戏，抓详情页提取分类写回。返回处理统计。 */
export async function enrichGameTags(): Promise<{ processed: number; tagged: number; failed: number }> {
  const pending = await sql<{ id: number; platform: string; url: string }[]>`
    SELECT g.id, g.platform, g.url
    FROM platform_games g
    WHERE g.tags = '{}' AND g.url IS NOT NULL AND g.url <> ''
      AND g.platform IN ('playgama', 'poki', 'crazygames')
    ORDER BY g.updated_at
    LIMIT ${MAX_PER_RUN}`;
  let tagged = 0, failed = 0;
  for (const game of pending) {
    const source = TAG_SOURCES[game.platform];
    let tags: string[] = [];
    try {
      const res = await guardedFetch(game.url, { timeoutMs: FETCH_TIMEOUT, headers: { "accept-language": "en,zh" } });
      if (res.status === 200) tags = normalizeTags(source.parse(res.text()));
    } catch {
      // 单个游戏失败不阻塞整轮
    }
    if (tags.length > 0) {
      await sql`UPDATE platform_games SET tags = ${tags}, updated_at = now() WHERE id = ${game.id}`;
      tagged++;
    } else {
      // 占位：标记"抓过但没有分类"，下轮不再选它。
      await sql`UPDATE platform_games SET tags = ARRAY['none']::text[], updated_at = now() WHERE id = ${game.id}`;
      failed++;
    }
  }
  return { processed: pending.length, tagged, failed };
}

/** 侧栏分类清单与各自游戏数（排除占位标签；只出词表内标签）。 */
export async function loadGameTagCounts(): Promise<Array<{ tag: string; games: number }>> {
  const vocab = new Set<string>([...GENRES, ...Object.values(EXTRA_LABELS)]);
  const rows = await sql<{ tag: string; games: number }[]>`
    SELECT t.tag, count(*) AS games
    FROM platform_games g, unnest(g.tags) AS t(tag)
    WHERE t.tag <> 'none'
    GROUP BY t.tag
    ORDER BY games DESC, t.tag`;
  return rows
    .filter(r => vocab.has(r.tag))
    .map(r => ({ tag: r.tag, games: Number(r.games) }));
}
