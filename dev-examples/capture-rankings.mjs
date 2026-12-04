// 手动触发一次榜单采集（验证 P1 引擎）
import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { captureAllBoards } from "@aihot/platform-rankings/capture";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const summary = await captureAllBoards();
console.log(JSON.stringify(summary, null, 2));
await closeDb();
