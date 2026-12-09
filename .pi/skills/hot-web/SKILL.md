---
name: hot-web
description: 快速启动 AIGameHot 本地站点（API 8301 + Web 8300 经 portless 代理，可选 worker 定时任务）并用默认浏览器打开。用于开发时把站点跑起来看页面、调接口、验证采集与推荐结果。
---

# AIGameHot 本地站点

一键拉起本项目的 API 与 Web（可选 worker），配好 portless 域名代理，浏览器直接打开站点。

## 启动

```bash
node .pi/skills/hot-web/scripts/start-web.cjs            # 启动 API + Web，并打开浏览器（默认 start）
node .pi/skills/hot-web/scripts/start-web.cjs --worker   # 额外启动 worker（采集/评分/推荐的 cron 定时任务）
node .pi/skills/hot-web/scripts/start-web.cjs status     # 各服务 pid、端口与 health
node .pi/skills/hot-web/scripts/start-web.cjs stop       # 停止全部
node .pi/skills/hot-web/scripts/start-web.cjs --no-open  # 启动但不弹浏览器
```

| 服务 | 默认端口 | 日志 |
| --- | --- | --- |
| API | 8301（固定） | `.data/api.log` |
| Web | 8300（固定，经 portless 代理） | `.data/web.log` |
| Worker（`--worker` 时） | 无端口 | `.data/worker.log` |

**端口不做顺延**：8300/8301 是站内约定（文档、配置、开放 API 都按它写），被占用就报错退出。确需换端口用环境变量 `HOT_API_PORT` / `HOT_WEB_PORT`。

脚本行为：

- 缺 `.env` 或缺 `node_modules`：直接报错提示先准备，不手搓
- 状态文件里有残留实例（`.data/services.json`）：先按 pid 清理再启动
- 启动后逐个等就绪（API `/api/health` 可达、Web 域名 HTTP 可达），任一未就绪就打印日志尾巴并失败
- Web 地址是 `https://web.aigamehot.localhost`（portless 代理 + 本地 https），启动后以输出为准

## 验收

- 输出「已启动」与 Web 地址
- `curl -s http://127.0.0.1:8301/api/health` 返回 `{"ok":true,"db":"ok",...}`（db 非 ok 说明数据库 Docker 容器 `aigamehot-db` 没起，`docker start aigamehot-db` 后等几秒自动恢复）
- `curl -sk -o /dev/null -w '%{http_code}' https://web.aigamehot.localhost/` 返回 200
- 浏览器已打开站点首页

任一不满足就报失败，不要说「应该已经起来了」。

## 注意

- 数据库依赖 Docker 容器 `aigamehot-db`（postgres 17，端口 5432）：机器重启后 Docker Desktop 常没起，health 报 `connect ECONNREFUSED 5432` 时先 `docker start aigamehot-db`
- 停止用脚本的 `stop`（按状态文件的 pid 杀进程树），不要按进程名杀 node
- 手动触发某个定时任务（采集/评分/推荐等）不需要 worker 常驻：`npm run job <schedule-name>`，如 `npm run job rankings.capture`
- 端口与域名约定见 `docs/deploy.md`；本 skill 只管本机开发启动，不做生产部署
