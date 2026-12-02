# Troubleshooting

## Installation

**`git submodule update` 报错或超时**
网络原因导致 GitHub 直连不稳定。为 git 配置代理后重试：
`git -c http.proxy=http://127.0.0.1:7897 submodule update --init --recursive`（端口按本机代理调整）。

**`npm install` 失败**
确认 Node >= 24（`node -v`）；删除 `node_modules` 与 lock 冲突后重装。

**`db:migrate` 连接失败**
检查 PostgreSQL 是否启动（`docker compose ps`），核对 `.env` 中 `DATABASE_URL` 的主机、端口、账号密码。

## Runtime

**页面打开为空白或 5xx**
按顺序确认三个进程都在跑：`dev:api`、`dev:worker`、`dev:web`；看对应进程日志的首个报错。

**采集有条目但前台没有内容**
精选打分流程未跑完或全部条目未达入选门槛；查看 worker 日志中筛选与打分结果。

**模型调用报鉴权错误**
核对 `.env` 中 `LLM_API_KEY` 与 `LLM_BASE_URL`；用最小请求验证 Key 有效。

**改了服务端代码页面行为没变**
watch 模式对个别变化不敏感，手动重启对应进程；浏览器端刷新（截图前先 reload）。

## Still Stuck

先查 `dev-docs/experience/` 下的踩坑记录；仍未解决则提 issue 并附：复现步骤、相关日志、`node -v` 输出。
