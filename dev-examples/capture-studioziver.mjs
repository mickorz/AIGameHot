import { installModules } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { captureByAdapter } from "@aihot/platform-rankings/adapters/registry";
import { seedGameEntities } from "@aihot/game-watch/entities";
import { sql, closeDb } from "@aihot/backend/db";
installModules(SERVER_MODULES);
await seedGameEntities();
// 确保 board 行存在
await sql`INSERT INTO ranking_boards (platform, board_key, title, adapter, enabled) VALUES ('studioziver', 'daily_games', 'Studio Ziver 每日游戏', 'studioziver_daily', true) ON CONFLICT (platform, board_key) DO NOTHING`;
const capture = await captureByAdapter("studioziver_daily", [{ id: 0, platform: "studioziver", board_key: "daily_games", title: "Studio Ziver 每日游戏", adapter: "studioziver_daily", config: {}, enabled: true }]);
console.log("capture:", JSON.stringify(capture.boards.daily_games?.length ?? 0), "款");
await closeDb();
