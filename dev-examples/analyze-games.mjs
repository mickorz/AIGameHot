import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { analyzeDueGames } from "@aihot/game-watch/analysis/profile";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const r = await analyzeDueGames();
console.log("分析结果:", JSON.stringify({ analyzed: r.analyzed, skipped: r.skipped }));
for (const x of r.results) console.log(" -", x.gameId, x.status, "research:", x.researchScore, "dev:", x.developerValueScore);
await closeDb();
