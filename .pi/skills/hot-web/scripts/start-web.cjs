// hot-web 启动器：拉起 AIGameHot 的 API(8301) 与 Web(8300, 经 portless 代理)，可带 worker，并打开默认浏览器
// 用法：node .pi/skills/hot-web/scripts/start-web.js [start|stop|status] [--no-open] [--worker]
// 端口可用 HOT_API_PORT / HOT_WEB_PORT 覆盖；被占用时直接报错（端口是站内约定，不做顺延）
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../../..');
const STATE_DIR = path.join(ROOT, '.data');
const STATE = path.join(STATE_DIR, 'services.json');
const IS_WIN = process.platform === 'win32';

const API_PORT = Number(process.env.HOT_API_PORT || 8301);
const WEB_PORT = Number(process.env.HOT_WEB_PORT || 8300);
const WEB_HOST = 'aigamehot.localhost';

const die = (msg) => {
  console.error(`[hot-web] ${msg}`);
  process.exit(1);
};

function readState() {
  if (!fs.existsSync(STATE)) return null;
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  } catch {
    return null;
  }
}

function writeState(state) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function portFree(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    const onFail = () => {
      sock.destroy();
      const srv = net.createServer();
      srv.once('error', () => resolve(false));
      srv.once('listening', () => srv.close(() => resolve(true)));
      srv.listen(port, '127.0.0.1');
    };
    sock.setTimeout(600);
    sock.once('connect', () => {
      sock.destroy();
      resolve(false);
    });
    sock.once('error', onFail);
    sock.once('timeout', onFail);
  });
}

function stopTree(pid) {
  if (!pid || !pidAlive(pid)) return;
  if (IS_WIN) spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' });
  else process.kill(pid, 'SIGTERM');
}

function waitHttp(url, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve) => {
    const tick = async () => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
        if (res.ok || res.status === 304) return resolve(true);
      } catch {}
      if (Date.now() - started > timeoutMs) return resolve(false);
      setTimeout(tick, 1000);
    };
    tick();
  });
}

function openBrowser(url) {
  if (IS_WIN) spawnSync('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true });
  else if (process.platform === 'darwin') spawnSync('open', [url], { stdio: 'ignore' });
  else spawnSync('xdg-open', [url], { stdio: 'ignore' });
}

function displayHost() {
  const candidates = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === 'IPv4' && !item.internal) candidates.push(item.address);
    }
  }
  return candidates.find(a => a.startsWith('192.168.'))
    || candidates.find(a => a.startsWith('10.'))
    || candidates.find(a => /^172\.(1[6-9]|2\d|3[01])\./.test(a))
    || '127.0.0.1';
}

async function start(argv) {
  const withWorker = argv.includes('--worker');
  const noOpen = argv.includes('--no-open');
  if (!fs.existsSync(path.join(ROOT, '.env'))) {
    die('缺 .env（数据库、模型 key 等配置）。先从 .env.example 复制并填写后重试。');
  }
  if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
    die('缺 node_modules，先运行 npm install。');
  }

  const state = readState() || {};
  // 残留实例先清理
  for (const key of ['api', 'web', 'worker']) {
    if (state[key]?.pid && pidAlive(state[key].pid)) stopTree(state[key].pid);
  }

  for (const [label, port] of [['API 8301', API_PORT], ['Web 8300', WEB_PORT]]) {
    if (!(await portFree(port))) die(`${label} 端口被占用（${port}）。用 HOT_API_PORT / HOT_WEB_PORT 换端口，或先 stop。`);
  }

  const spawnOpts = { cwd: ROOT, env: process.env, stdio: 'ignore', detached: true };
  const apiLog = fs.openSync(path.join(STATE_DIR, 'api.log'), 'a');
  const webLog = fs.openSync(path.join(STATE_DIR, 'web.log'), 'a');
  const api = spawn('node', ['--env-file=.env', 'apps/api/src/main.ts'], { ...spawnOpts, stdio: ['ignore', apiLog, apiLog] });
  // Web 经 portless 代理到 8300（https://aigamehot.localhost）；stdout 日志进文件
  const web = spawn('portless', ['aigamehot', '--app-port', String(WEB_PORT), 'node', '--env-file=.env', 'apps/web/server.ts'], {
    cwd: ROOT, env: { ...process.env, PORTLESS_QUIET: '1' }, stdio: ['ignore', webLog, webLog], detached: true,
    shell: IS_WIN,
  });
  let worker = null;
  const workerLog = withWorker ? fs.openSync(path.join(STATE_DIR, 'worker.log'), 'a') : null;
  if (withWorker) {
    worker = spawn('node', ['--env-file=.env', 'apps/worker/src/main.ts'], { ...spawnOpts, stdio: ['ignore', workerLog, workerLog] });
  }

  writeState({ api: { pid: api.pid, port: API_PORT }, web: { pid: web.pid, port: WEB_PORT }, worker: worker ? { pid: worker.pid } : null });

  // 就绪检查走本地端口（http）：portless 的 https 链路是自签证书，node fetch 会报 SELF_SIGNED_CERT_IN_CHAIN
  const apiUp = await waitHttp(`http://127.0.0.1:${API_PORT}/api/health`);
  const webUp = await waitHttp(`http://127.0.0.1:${WEB_PORT}/`);
  if (!apiUp || !webUp) {
    console.error('[hot-web] 启动未就绪，日志尾巴：');
    for (const f of ['api.log', 'web.log', 'worker.log']) {
      const p = path.join(STATE_DIR, f);
      if (fs.existsSync(p)) console.error(`--- ${f} ---\n${fs.readFileSync(p, 'utf8').split('\n').slice(-6).join('\n')}`);
    }
    process.exit(1);
  }

  const url = `https://${WEB_HOST}/`;
  if (!noOpen) openBrowser(url);
  console.log(`[hot-web] 已启动`);
  console.log(`  API  http://127.0.0.1:${API_PORT}/api/health  → {"ok":true,...}`);
  console.log(`  Web  ${url}`);
  if (withWorker) console.log('  Worker 定时任务运行中（采集/评分/推荐 cron）');
  console.log(`  停止：node .pi/skills/hot-web/scripts/start-web.js stop`);
  // 子进程已 detached 独立运行；显式退出，避免宿主终端杀进程树时连带子进程
  process.exit(0);
}

function stop() {
  const state = readState() || {};
  for (const key of ['api', 'web', 'worker']) {
    const s = state[key];
    if (s?.pid && pidAlive(s.pid)) {
      stopTree(s.pid);
      console.log(`[hot-web] 已停止 ${key}（pid ${s.pid}）`);
    } else {
      console.log(`[hot-web] ${key} 未在运行`);
    }
  }
  writeState({});
}

async function status() {
  const state = readState() || {};
  const rows = [];
  for (const key of ['api', 'web', 'worker']) {
    const s = state[key];
    const alive = s?.pid && pidAlive(s.pid);
    rows.push(`${key.padEnd(7)} ${alive ? '运行中' : '未运行'}${s?.port ? ` (端口 ${s.port})` : ''}  pid ${s?.pid ?? '-'}`);
  }
  console.log(rows.join('\n'));
  const health = await fetch(`http://127.0.0.1:${API_PORT}/api/health`, { signal: AbortSignal.timeout(3000) })
    .then(r => r.json()).catch(() => null);
  console.log(health ? `health: ok=${health.ok} db=${health.db}` : 'health: 无响应');
}

async function main() {
  const [cmd, ...argv] = process.argv.slice(2);
  if (cmd === 'stop') stop();
  else if (cmd === 'status') await status();
  else await start([cmd, ...argv]);
}
main().catch((e) => die(e.message || String(e)));
