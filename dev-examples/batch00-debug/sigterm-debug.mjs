// 复刻 tests/analyze.test.ts 的 SIGTERM 用例流程，观察子进程是否处理任务
import { spawn } from "node:child_process";
import { gate, stub, pointModels, tag } from "../../tests/setup.ts";
import { sql, closeDb } from "@aihot/backend/db";
import { getBoss, stopBoss, QUEUES } from "@aihot/backend/jobs/queue";
import { upsertMaterial } from "@aihot/backend/content/materials";

const T = tag();
const SHUTDOWN_SOURCE = `debug-stop-${T}`;
let calls = [];
const scoreAsked = gate(), structureAsked = gate(), writingAsked = gate();
const scoreAnswer = gate(), structureAnswer = gate(), writingAnswer = gate();
scoreAnswer.open(); structureAnswer.open();

const provider = await stub(async (_hit, request) => {
  const step = (await import("../../tests/analysis-steps.ts")).analysisStep(request.body);
  calls.push(step);
  console.log("[stub] request", step, "total", calls.length);
  const count = calls.filter(s => s === step).length;
  if (step === "score" && count === 1) { scoreAsked.open(); await scoreAnswer.promise; }
  if (step === "structure" && count === 1) { structureAsked.open(); await structureAnswer.promise; }
  if (step === "understand") { writingAsked.open(); await writingAnswer.promise; }
  const content = step === "prefilter" ? { label: "PASS", reason: "browser game release" }
    : step === "score" ? { attentionScore: 60 }
      : step === "structure" ? { category: "new-games", tags: ["新游上线"], subjects: [], fact: { title: "新游戏上线" } }
        : { itemType: "game_release", authorRole: "principal", tags: ["新游上线"], editorialJudgment: "游戏有明确的玩法升级", titleZh: `新游戏上线 ${T}`, summaryZh: "游戏上线并支持手柄和排行榜。" };
  return { id: `stub-${calls.length}`, choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } };
});

const script = `
    import { getBoss, stopBoss, QUEUES } from '@aihot/backend/jobs/queue';
    import { shutdownSignal } from '@aihot/backend/lib/shutdown';
    import { registerContentJobs } from '@aihot/backend/jobs/content';
    import { closeDb } from '@aihot/backend/db';
    QUEUES.analyze = process.env.TEST_ANALYZE_QUEUE;
    let stopping = false;
    process.on('SIGTERM', async () => {
      if (stopping) return;
      stopping = true;
      shutdownSignal.abort();
      process.send({ stopping: true });
      await stopBoss();
      await closeDb();
      process.disconnect();
    });
    await registerContentJobs(await getBoss());
    process.send({ ready: true });
  `;
const queue = `debug.analyze-stop-${T}`;
const env = { ...process.env, TEST_ANALYZE_QUEUE: queue, MODEL_CALLS_ENABLED: "true", AIHOT_CREDENTIALS_DIR: "/nonexistent-test-credentials" };
pointModels(provider.url, undefined, env);
const child = spawn(process.execPath, ["--input-type=module", "-e", script], { cwd: process.cwd(), env, stdio: ["ignore", "pipe", "pipe", "ipc"] });
let stderr = "";
child.stderr.on("data", c => { stderr += c.toString(); });
child.on("message", m => console.log("[child msg]", m));
child.on("exit", (code, sig) => console.log("[child exit]", code, sig));

await sql`INSERT INTO sources (id,name,kind,tier,participation_mode,next_fetch_at) VALUES (${SHUTDOWN_SOURCE},'debug','rss','T1','editorial','2100-01-01')`;
const { articleId } = await upsertMaterial({ sourceId: SHUTDOWN_SOURCE, url: `https://example.org/debug-stop-${T}`, title: `Final game release ${T}`,
  bodyText: `A studio released a new browser game. ${T} ` + "The release explains game modes. ".repeat(10),
  bodyStatus: "ok", language: "en", via: "fetch", publishedAt: new Date(Date.now() - 60_000) });
console.log("article", articleId);

const boss = await getBoss();
await boss.createQueue(queue, { policy: "short", retryLimit: 4, retryDelay: 1, expireInSeconds: 120 });
const jobId = await boss.send(queue, { articleId }, { singletonKey: articleId });
console.log("job", jobId);

await Promise.race([
  Promise.all([new Promise(r => child.on("message", m => m.ready && r())), writingAsked.promise]),
  new Promise(r => setTimeout(() => r("TIMEOUT"), 30000)),
]);
console.log("calls so far:", calls, "job state:", (await sql`SELECT state FROM pgboss.job WHERE id=${jobId}`)[0]);
console.log("child stderr tail:", stderr.slice(-1500));
child.kill("SIGKILL");
await stopBoss(); await provider.close(); await closeDb();
process.exit(0);
