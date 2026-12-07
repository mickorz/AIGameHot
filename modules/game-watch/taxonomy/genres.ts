// 玩法品类标准词表（Batch 3A）：AI 输出的品类必须映射到这里；映射不到的标记待归一。
// 品类与机制不是一回事：品类回答「这是什么类型的游戏」，机制回答「它怎么玩」。

/** 一级品类（统计口径的最小单位）。 */
export const GENRES = ["Puzzle", "Casual", "Action", "Simulation", "Arcade", "Strategy", "Sports", "Racing", "Trivia", "Word"] as const;
export type Genre = (typeof GENRES)[number];

/** 品类 → 二级品类（描述用，聚合按一级）。 */
export const SUBGENRES: Partial<Record<Genre, readonly string[]>> = {
  Puzzle: ["Sort", "Match", "Physics", "Logic"],
  Casual: ["Merge", "Idle", "Clicker", "Time Management"],
  Action: ["Shooter", "Survival", "Roguelike", "Platformer"],
  Simulation: ["Tycoon", "Farming", "Management", "Sandbox"],
  Arcade: ["Runner", "Dodging", "io", "Skill"],
};

/** 常见变体 → 标准一级品类（AI 写法的归一化，全小写匹配）。 */
export const GENRE_ALIASES: Readonly<Record<string, Genre>> = {
  puzzle: "Puzzle", "益智": "Puzzle", "brain": "Puzzle", logic: "Puzzle",
  casual: "Casual", "休闲": "Casual", hypercasual: "Casual", "hyper-casual": "Casual", "超休闲": "Casual",
  action: "Action", "动作": "Action", shooter: "Action", "射击": "Action", fps: "Action", survival: "Action", "生存": "Action", roguelike: "Action", platformer: "Action",
  simulation: "Simulation", "模拟": "Simulation", sim: "Simulation", tycoon: "Simulation", "经营": "Simulation", farming: "Simulation", sandbox: "Simulation",
  arcade: "Arcade", runner: "Arcade", endless: "Arcade", io: "Arcade",
  strategy: "Strategy", "策略": "Strategy", towerdefense: "Strategy", "tower-defense": "Strategy", td: "Strategy",
  sports: "Sports", "运动": "Sports", racing: "Racing", "赛车": "Racing", driving: "Racing",
  trivia: "Trivia", quiz: "Trivia", word: "Word", "文字": "Word",
};

/** 品类归一化：命中词表返回标准写法；映射不到返回 null（待人工归一，不强行猜）。 */
export function normalizeGenre(input: string): Genre | null {
  const key = input.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if ((GENRES as readonly string[]).includes(key)) return input as Genre;
  return GENRE_ALIASES[key] ?? null;
}
