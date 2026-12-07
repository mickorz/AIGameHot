import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { captureAllBoards } from "@aihot/platform-rankings/../../backend/src/sources/collect";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
// 直接跑 collectSource 需要信源行——但 rankings 模块不走 sources 表。
// 用 captureByAdapter 的结果手动写库太复杂。改用 scoring/score.ts 的方式：
// 实际上 rankings 的采集流程是 platform-rankings 模块自己的——看它是否有 capture job
console.log("检查 platform-rankings 模块的采集调度...");
await closeDb();
