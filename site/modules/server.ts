// The backend of the site's modules, installed by the api and the worker when they start (site/modules/index.ts).
import type { ServerModule } from "@aihot/backend/modules";
import { rankingsServerModule } from "@aihot/platform-rankings/server";
import { gameWatchServerModule } from "@aihot/game-watch/server";

export const SERVER_MODULES: readonly ServerModule[] = [rankingsServerModule, gameWatchServerModule];
