import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { computeTrends } from "@aihot/game-watch/trends/aggregate";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const r = await computeTrends();
console.log("趋势结果:", JSON.stringify(r));
await closeDb();
