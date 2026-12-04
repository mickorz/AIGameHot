// Playgama 榜单采集 PoC：抓取首页与榜单页原始 HTML 存样本
// 用法：node --env-file-if-exists=.env fetch-playgama.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = `${HERE}/samples`;
mkdirSync(OUT, { recursive: true });

const PROXY = process.env.EGRESS_PROXY_URL ?? "";
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").slice(0, 12); // YYYYMMDDHHmm

const targets = [
  { name: "home", url: "https://playgama.com/" },
];

const dispatcher = PROXY ? undefined : undefined; // 代理走 undici ProxyAgent
let agent;
if (PROXY) {
  const { ProxyAgent, fetch: undiciFetch } = await import("undici");
  agent = new ProxyAgent(PROXY);
  globalThis.__fetch = undiciFetch;
}

for (const t of targets) {
  const res = await (globalThis.__fetch ?? fetch)(t.url, {
    dispatcher: agent,
    headers: { "user-agent": "Mozilla/5.0 (compatible; AIGameHotBot/1.0; +https://web.aigamehot.localhost/about)", "accept-language": "en" },
    timeout: 40_000,
  });
  const body = Buffer.from(await res.arrayBuffer());
  const file = `${OUT}/${stamp}-${t.name}.html`;
  writeFileSync(file, body);
  console.log(JSON.stringify({ target: t.name, status: res.status, bytes: body.length, file }));
}
