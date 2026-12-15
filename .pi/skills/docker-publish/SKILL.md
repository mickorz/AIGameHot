---
name: docker-publish
description: 把 AIGameHot 发布到腾讯云生产服务器（101.33.255.175，Docker Compose 栈）。流程：本地提交推送 GitHub，服务器经 ghfast.top 代理 git pull，.env 用「模板+注入」方式同步（绝不入 git），docker compose up -d 重建，最后按清单验证（容器 healthy、/api/health、页面 200、AI 调用）。用户说发布到服务器、部署上线、更新生产、同步服务器代码时使用。本机开发启动用 hot-web skill。
---

# AIGameHot 生产发布（腾讯云 Docker）

发布模型：**代码走 GitHub，配置不走**。服务器从 GitHub 拉代码（ghfast.top 代理），`.env` 由「模板 + 注入」在服务器上生成。全程经 Xshell MCP 操作服务器，无堡垒机、无镜像 tar。

## 目标环境

| 项 | 值 |
| --- | --- |
| 服务器 | 101.33.255.175（VM-20-17-centos，CentOS 7，Xshell 会话 `tengxunyun`） |
| 仓库路径 | `/opt/aigamehot/aigamehot-repo`（ghfast.top 克隆，跟踪 origin/main） |
| 栈 | compose 五容器：web(8300 对外) / api / db(postgres:17 debian) / worker / setup(迁移+种子) |
| 访问 | http://101.33.255.175:8300 |
| 凭据 | `.env` 在服务器仓库根；管理员密码在其中 `ADMIN_PASSWORD` |

## 前置检查（每次发布前）

1. **Xshell 桥接在线**：`xshell_list_sessions()` 有返回且 `tengxunyun` 在列表。MCP 调用超时/回显错乱 = bridge 休眠或死了——先发一条简单命令（`echo ok`）试探，没响应就让用户在 Xshell 标签里按回车唤醒，仍不行让用户重跑 bridge.js，**不要自己换方案**。
2. **本地状态**：`git status` 干净、`npm run typecheck` 过、测试过（改了采集/评分逻辑时）。未提交改动**不会**进生产——发布的是 main 分支已推送内容。

## 发布流程

### 1. 本地提交推送

```bash
git add -A && git commit -m "..." && git push
```

记下 commit 短 hash，之后服务器上核对。

### 2. 服务器拉代码

```
cd /opt/aigamehot/aigamehot-repo && git status --short
```

- **有本地改动（M 开头）**：先判断来源。若是历次排障留下的临时修改（Dockerfile、docker-compose.yml 等）且远端 main 已包含等效修复，`git checkout -- <文件>` 丢弃后再 pull；拿不准就先 `git diff` 看内容再决定。
- **铁律：在服务器上直接改文件修的 bug，必须立即提交推送回 GitHub**（本地仓库同步修改 → commit → push）。只在服务器本地改而仓库没改，下次 pull 就会丢——实战中 postgres alpine→debian 的修复只改了服务器 compose 文件，排障时 `git checkout --` 丢弃后问题原样复发（db 起不来，容器日志重现 `Operation not permitted`）。
- **pull 失败 Aborting**：就是本地改动挡路，按上条处理，不要 `git reset --hard`（会伤到 `.env` 之外可能存在的其他手工文件——虽然 `.env` 被 ignore 不受影响）。

```
git pull --depth 5 origin main
```

pull 后 `git log --oneline -1` 核对 hash 与本地一致。

### 3. .env 同步（代码带模板变更时才需要）

规则：**`.env` 绝不入 git**（`.gitignore` 已防）。它含真实密钥，只能通过 Xshell 在服务器上生成。

三种情况：

- **没改配置**：跳过，服务器 `.env` 原样保留。
- **模板加了新字段**（改了 `.env.docker` 并推送）：模板经 git pull 到服务器（git 对象校验，内容绝对完整），在服务器上执行「模板覆盖 + 注入 + 继承」：

  ```bash
  cd /opt/aigamehot/aigamehot-repo
  cp -f .env /opt/aigamehot/app/.env.bak     # 备份现配置（密钥来源）
  cp -f .env.docker .env                      # 用模板覆盖（CentOS cp 别名带 -i，必须 -f）
  # 注入本次变更的值（见下「值注入规范」）
  # 继承密钥类字段：
  for K in SESSION_SECRET IMG_PROXY_SIGN_SECRET POSTGRES_PASSWORD ADMIN_PASSWORD; do
    V=$(grep "^$K=" /opt/aigamehot/app/.env.bak | head -1); [ -n "$V" ] && sed -i "s|^$K=.*|$V|" .env
  done
  grep -cE "^(SESSION_SECRET|IMG_PROXY_SIGN_SECRET|POSTGRES_PASSWORD|ADMIN_PASSWORD|LLM_BASE_URL|LLM_API_KEY|LLM_MODEL)=..+" .env
  ```

  校验计数应为 7（或按模板实际必填数）。**cp 不带 -f 会卡在 `overwrite ?` 交互确认**，MCP 会话里表现为命令停住不返回。

- **只改个别值**（如换 LLM key）：直接 `sed -i` 单行替换，不整文件覆盖。

**值注入规范**：经 Xshell 发送的 sed 替换文本里不要有中文、单引号、`/`（用 `|` 做 sed 分隔符）、反斜杠。LLM_API_KEY 这类 `[A-Za-z0-9.]+` 的值可安全内联。

### 4. 重建容器

```
cd /opt/aigamehot/aigamehot-repo && docker compose up -d 2>&1 | tail -3
```

- Dockerfile/依赖变了会自动重新 build（首次 build 较慢，耐心等）。
- **db 必须用 `postgres:17`（debian），绝不能换 alpine**——服务器旧内核下 alpine 镜像会因 seccomp 报 `Operation not permitted` 起不来。
- 等约 30 秒再验证。

### 5. 验证清单（全部通过才算发布成功）

```
docker compose ps --format '{{.Name}}\t{{.Status}}'          # 期望: api/db/web/worker 全 Up，db 带 (healthy)
curl -s http://127.0.0.1:8300/api/health                     # 期望: {"ok":true,"db":"ok",...}
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8300/          # 期望: 200
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8300/library   # 期望: 200
docker logs aihot-setup-1 2>&1 | tail -3                     # 期望: database is up to date
```

任一不满足就报失败并排查，不要说「应该已经起来了」。

### 6. AI 链路验证（换了 LLM 配置时）

在 api 容器内发一次最小真实调用（一次调用，几分钱），直接验证 URL + key + 模型名：

```
docker exec aihot-api-1 node -e 'fetch(process.env.LLM_BASE_URL+"/chat/completions",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+process.env.LLM_API_KEY},body:JSON.stringify({model:process.env.LLM_MODEL,messages:[{role:"user",content:"reply with exactly: OK"}]})}).then(r=>r.text()).then(t=>console.log(t.slice(0,300))).catch(e=>console.log("ERR",e.message))'
```

期望返回 `{"choices":[{..."content":"OK"...}]}`。报 401/404/模型不存在时按错误信息修 `.env` 后 `docker compose up -d` 重建。另确认 `docker logs aihot-worker-1` 无持续的模型调用报错。

注：数据卷重建（volume 被删过）后 `/rankings` 返回 503 是**预期状态**——表是空的，等首轮 07:00 采集 cron 跑完即恢复，不要当成发布失败。

## 数据库排障

db 显示 `Restarting (1)` / `unhealthy` / `dependency failed to start` 时：

```
docker logs aihot-db-1 2>&1 | tail -15                              # 先看日志，别猜
docker inspect aihot-db-1 --format '{{.State.Status}} restarts={{.RestartCount}}'
```

常见原因与处置：

- **数据卷被删**（曾执行过 `docker volume prune`）：setup 容器会重新迁移建表，等首轮 cron 重新采集即可，rankings/watch 短期空是正常的。
- **POSTGRES_PASSWORD 与卷内不一致**：改了密码但复用旧卷时 postgres 拒绝启动（日志里有 `password authentication failed` 或初始化报错）。要么恢复旧密码，要么明确接受删卷重建（**删卷=清库**，需用户确认）。
- `docker volume prune` / `docker system prune -a` 是危险命令：前者会删掉 db 数据卷，后者删所有未用镜像（含回滚位）。只在用户明确同意后执行。

## 硬性禁忌

1. **`.env`、`.env.docker`（填写后）永不入 git**。`.gitignore` 有 `.env.docker` 条目；若 git status 显示它们被追踪，立即 `git rm --cached` 并提交 ignore 修复。
2. **postgres 镜像不用 alpine**（见上）。compose 里的 `image: postgres:17` 已在仓库修复（`5dd684c`），不要在服务器上局部改回来。
3. **经 Xshell 传内容的服务器脚本只用 ASCII**。中文经终端编码会乱码/截断，引号失配让命令卡在 `>` 续行。
4. **不要用 Xshell 传长行文件内容**（>200 字符的行会随机丢字符，且很难发现）。文件传输优先级：
   1. 文件在 GitHub 上有 → git pull 带下来（git 校验，最可靠）；
   2. 短内容 → sed 内联注入；
   3. 确需传大内容 → base64 按行分段 heredoc 传输后**必须 md5 与本地比对**，不一致逐行比对修复（实战中 200 字符行丢过首字符导致 LLM 配置整段损坏）。
5. **中断卡住的命令**：发 `xshell_send` 的 `text: "\u0003"` + `appendEnter: false`（等价 Ctrl+C）。
6. 服务器磁盘紧张时先查 `docker system df` 与大日志，清理方案见 `dev-docs/research/2026-12-14-腾讯云磁盘占用报告.md`。

## 回滚

代码回滚 = 服务器 `git reset --hard <旧commit>` + `docker compose up -d`（旧 commit 必须已存在于本地仓库的 shallow 历史里，必要时先 `git fetch --depth 20`）。配置回滚 = `/opt/aigamehot/app/.env.bak` 恢复。数据库回滚没有现成机制，发布前确认迁移文件无破坏性变更是唯一防线。
