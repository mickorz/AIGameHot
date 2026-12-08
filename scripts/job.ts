// 手动触发一个已注册的定时任务（开发 / 运维助手），与 cron 走同一 run 函数与 job_runs 审计。
// 用法：node --env-file-if-exists=.env scripts/job.ts <schedule-name> ...
//   不带参数列出全部任务名；带参数执行对应任务（如 rankings.capture、game-watch.daily-pick）。
import { closeDb } from "@aihot/backend/db";
import { recordRun, stopBoss } from "@aihot/backend/jobs/queue";
import { installModules, serverModules, type Scheduled } from "@aihot/backend/modules";
import { SERVER_MODULES } from "@aihot/site/modules/server";
import { ENGINE_SCHEDULES } from "../apps/worker/src/schedules.ts";

installModules(SERVER_MODULES);
const all: Scheduled[] = [...ENGINE_SCHEDULES, ...serverModules().flatMap((m) => m.schedules ?? [])];
const names = process.argv.slice(2);
if (names.length === 0) {
  console.log("可用任务（node --env-file-if-exists=.env scripts/job.ts <name> 执行）：");
  for (const s of all) console.log(`  ${s.name}  ${s.cron}`);
  await stopBoss();
  await closeDb();
  process.exit(0);
}
try {
  for (const name of names) {
    const s = all.find(x => x.name === name);
    if (!s) {
      console.error(`未知任务：${name}（不带参数运行可列出全部）`);
      process.exitCode = 1;
      continue;
    }
    const started = performance.now();
    const r = await recordRun(s.name, s.run);
    console.log(`${name} 完成（${Math.round(performance.now() - started)}ms）`);
    if (r !== undefined && r !== null) console.log(JSON.stringify(r, null, 1).slice(0, 2000));
  }
} finally {
  await stopBoss();
  await closeDb();
}
