import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { runDailyPick } from "@aihot/game-watch/daily-pick/selector";
import { closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
const date = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10); // 北京时间日期（沙盒脚本，自含实现）
const r = await runDailyPick(date);
console.log("Daily Pick:", JSON.stringify({ date: r.date, pickType: r.pickType, gameId: r.gameId, name: r.name, candidates: r.candidates, reasons: r.reasons }));
await closeDb();
