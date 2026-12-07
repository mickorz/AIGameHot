import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { computeAllScores } from "@aihot/game-watch/scoring/score";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const r = await computeAllScores();
console.log("评分结果:", JSON.stringify(r));
await closeDb();
