import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { discoverFromRankings } from "@aihot/game-watch/discovery/ranking";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const r = await discoverFromRankings();
console.log("榜单发现:", JSON.stringify(r));
await closeDb();
