// 手动跑一篇分析，观察 processArticle 的真实返回
import { sql, closeDb } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { processArticle } from "@aihot/backend/jobs/content";

const [row] = await sql`SELECT id, source_id, title, processing_error FROM articles WHERE processing_state='new' ORDER BY created_at LIMIT 1`;
console.log("样本文章:", row.id, row.title?.slice(0, 40), "| 旧错误:", (row.processing_error ?? "").slice(0, 80));

const result = await processArticle(row.id);
console.log("processArticle 返回:", JSON.stringify(result));

const [after] = await sql`SELECT processing_state, left(processing_error,150) AS err, processing_attempts FROM articles WHERE id = ${row.id}`;
console.log("处理后状态:", JSON.stringify(after));

const [r] = await sql`SELECT purpose, status, left(error,120) AS err FROM receipts ORDER BY created_at DESC LIMIT 2`;
console.log("最新回执:", JSON.stringify(r));

await stopBoss();
await closeDb();
