import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { discoverFromNews } from "@aihot/game-watch/discovery/news";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const r = await discoverFromNews();
console.log("新闻发现:", JSON.stringify(r));
await closeDb();
