// 玩法机制标准词表（Batch 3A）：机制跨品类复用（Merge 既出现在 Casual 也出现在 Simulation），
// 聚合按「机制组合」发现跨品类玩法趋势。

/** 机制类别。 */
export const MECHANIC_CATEGORIES = ["core", "growth", "random", "combat", "social", "economy"] as const;
export type MechanicCategory = (typeof MECHANIC_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<MechanicCategory, string> = {
  core: "核心机制",
  growth: "成长机制",
  random: "随机机制",
  combat: "战斗机制",
  social: "社交机制",
  economy: "经济机制",
};

/** 标准机制标签（统计口径）。 */
export const MECHANICS = [
  // core
  "Merge", "Match", "Sorting", "Physics", "Clicker", "Idle", "Building", "Dodging", "Aiming",
  // growth
  "Upgrade", "Collection", "Evolution", "Unlock", "Level Progression",
  // random
  "Random Events", "Procedural Generation", "Loot", "RNG",
  // combat
  "Auto Battle", "Skill Build", "Tower Defense", "Boss Fight",
  // social
  "Multiplayer", "Co-op", "PvP", "Leaderboard",
  // economy
  "Trading", "Resource Management", "Currency", "Shop",
] as const;
export type Mechanic = (typeof MECHANICS)[number];

/** 常见变体 → 标准机制（AI 写法归一化，全小写比较）。 */
export const MECHANIC_ALIASES: Readonly<Record<string, Mechanic>> = {
  merge: "Merge", merging: "Merge", "合成": "Merge",
  match: "Match", matching: "Match", "匹配": "Match", "三消": "Match",
  sort: "Sorting", sorting: "Sorting", "整理": "Sorting",
  physics: "Physics", "物理": "Physics",
  clicker: "Clicker", clicking: "Clicker", "点击": "Clicker", tap: "Clicker",
  idle: "Idle", incremental: "Idle", "放置": "Idle",
  build: "Building", building: "Building", construction: "Building",
  dodge: "Dodging", dodging: "Dodging", "躲避": "Dodging",
  aim: "Aiming", aiming: "Aiming", "瞄准": "Aiming",
  upgrade: "Upgrade", "升级": "Upgrade", upgrades: "Upgrade",
  collect: "Collection", collection: "Collection", "收集": "Collection",
  evolve: "Evolution", evolution: "Evolution", "进化": "Evolution",
  unlock: "Unlock", "解锁": "Unlock",
  progression: "Level Progression", "关卡": "Level Progression",
  "random": "Random Events", "随机事件": "Random Events",
  procedural: "Procedural Generation", "随机生成": "Procedural Generation",
  loot: "Loot", "掉落": "Loot", rng: "RNG",
  autobattle: "Auto Battle", "auto-battle": "Auto Battle", "自动战斗": "Auto Battle",
  skillbuild: "Skill Build", "skill-build": "Skill Build", "buildcraft": "Skill Build",
  towerdefense: "Tower Defense", "tower-defense": "Tower Defense", td: "Tower Defense",
  boss: "Boss Fight", "boss-fight": "Boss Fight",
  multiplayer: "Multiplayer", "多人": "Multiplayer", pvp: "PvP", coop: "Co-op", "co-op": "Co-op", "合作": "Co-op",
  leaderboard: "Leaderboard", "排行榜": "Leaderboard",
  trade: "Trading", trading: "Trading", "交易": "Trading",
  resource: "Resource Management", "资源": "Resource Management", "资源管理": "Resource Management",
  currency: "Currency", shop: "Shop", "商店": "Shop",
};

/** 机制归一化：命中词表返回标准写法；映射不到返回 null（待人工归一）。 */
export function normalizeMechanic(input: string): Mechanic | null {
  const key = input.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if ((MECHANICS as readonly string[]).includes(input.trim())) return input.trim() as Mechanic;
  return MECHANIC_ALIASES[key] ?? null;
}

/** 机制 → 所属类别（聚合描述用）。 */
export function mechanicCategory(mechanic: Mechanic): MechanicCategory {
  if (["Merge", "Match", "Sorting", "Physics", "Clicker", "Idle", "Building", "Dodging", "Aiming"].includes(mechanic)) return "core";
  if (["Upgrade", "Collection", "Evolution", "Unlock", "Level Progression"].includes(mechanic)) return "growth";
  if (["Random Events", "Procedural Generation", "Loot", "RNG"].includes(mechanic)) return "random";
  if (["Auto Battle", "Skill Build", "Tower Defense", "Boss Fight"].includes(mechanic)) return "combat";
  if (["Multiplayer", "Co-op", "PvP", "Leaderboard"].includes(mechanic)) return "social";
  return "economy";
}
