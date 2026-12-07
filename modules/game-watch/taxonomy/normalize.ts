// 画像归一化（Batch 3A）：AI 输出 → 标准词表。映射不到的保留原文并标记 pending，
// 供人工补词表；统计聚合只用标准词（pending 不参与，避免同一玩法十种写法污染统计）。

import { normalizeGenre, type Genre } from "./genres.ts";
import { normalizeMechanic, type Mechanic } from "./mechanics.ts";

/** 归一化后的画像（与 AI 原始输出并行存储：原始存档可追溯，归一化参与统计）。 */
export interface NormalizedProfile {
  genrePrimary: Genre | null;
  genreSecondary: Array<{ raw: string; normalized: Genre | null }>;
  /** 标准机制（参与统计）。 */
  mechanics: Mechanic[];
  /** 映射不到词表的机制原文（待人工归一）。 */
  pendingMechanics: string[];
}

export function normalizeProfile(raw: { genrePrimary: string | null; genreSecondary?: string[] | null; mechanics?: string[] | null }): NormalizedProfile {
  const genrePrimary = raw.genrePrimary ? normalizeGenre(raw.genrePrimary) : null;
  const genreSecondary = (raw.genreSecondary ?? []).map(g => ({ raw: g, normalized: normalizeGenre(g) }));
  const mechanics: Mechanic[] = [];
  const pendingMechanics: string[] = [];
  for (const m of raw.mechanics ?? []) {
    const n = normalizeMechanic(m);
    if (n) { if (!mechanics.includes(n)) mechanics.push(n); }
    else if (!pendingMechanics.includes(m)) pendingMechanics.push(m);
  }
  return { genrePrimary, genreSecondary, mechanics, pendingMechanics };
}
