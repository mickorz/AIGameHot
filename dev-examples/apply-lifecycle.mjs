import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { applyLifecycle } from "@aihot/game-watch/lifecycle/transition";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const r = await applyLifecycle();
console.log("生命周期:", JSON.stringify({ 条目: r.items, 转换: r.transitions.length }));
for (const t of r.transitions.slice(0, 5)) console.log(" -", t.gameId, t.from, "→", t.to, "|", t.reason);
await closeDb();
