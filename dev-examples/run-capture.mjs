import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { captureAllBoards } from "@aihot/platform-rankings/capture";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const r = await captureAllBoards();
console.log(JSON.stringify(r, null, 1));
await closeDb();
