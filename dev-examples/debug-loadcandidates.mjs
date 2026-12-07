import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { loadCandidateRows } from "@aihot/game-watch/daily-pick/selector";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const rows = await loadCandidateRows();
console.log("rows:", rows.length);
if (rows.length > 0) console.log("首行:", JSON.stringify(rows[0]));
await closeDb();
