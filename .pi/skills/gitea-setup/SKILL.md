---
name: gitea-setup
description: 在腾讯云生产服务器（101.33.255.175）上经 Xshell MCP 安装 Gitea（已装则跳过）、等待用户完成网页安装向导（gate）、配置内置 SSH（2222 端口）并把本地 ssh 公钥注入 Gitea，含连接探测与端到端验证。用户说安装 gitea、服务器上建 gitea、配置 gitea ssh、把本地密钥配到 gitea、gitea 初始化时使用。aihot 应用发布用 docker-publish，本 skill 不负责。
---

# Gitea 部署与 SSH 配置（腾讯云 + Xshell）

流程模型：**agent 经 Xshell MCP 操作服务器；网页安装向导和腾讯云安全组只能由用户本人完成，这是两道 gate。** 代码级操作全部可幂等重跑（已装的步骤自动跳过）。

## 目标环境

| 项 | 值 |
| --- | --- |
| 服务器 | 101.33.255.175（VM-20-17-centos，CentOS 7，Xshell 会话 `tengxunyun`，root 登录） |
| 数据目录 | `/opt/gitea`（挂载到容器 `/data`，含 SQLite 库、仓库、配置；`docker rm` 容器不动它） |
| 容器 | `gitea`（独立容器，`--restart unless-stopped`，不属于 aihot compose 栈） |
| 端口 | 3000 = Web；2222 = SSH（宿主机与容器内统一 2222，见「硬性禁忌」第 1 条） |
| 配置文件 | `/opt/gitea/gitea/conf/app.ini`（安装向导完成后生成，`INSTALL_LOCK = true` 即向导已完成） |
| 管理员 | 安装向导里用户自建（本机已存在 `mickorz`） |
| 本地密钥 | Windows Git-Bash 环境，`HOME=/c/Users/zhangqi95`，密钥在 `~/.ssh/`（本机为 `id_ed25519`） |

## 阶段 0：连接前置检查（每次开始必做）

经 codemode 调 `tools.mcp__xshell__*`（xshell 工具不在直接工具列表里，**参数一律对象形式**）：

```js
const r = await tools.mcp__xshell__xshell_list_sessions({});
// 期望: sessionId "tengxunyun"，liveness.state === "online"（staleAfterMs 15000）
const e = await tools.mcp__xshell__xshell_exec({ sessionId: "tengxunyun", command: "echo ok && hostname", timeoutMs: 15000 });
// 期望: 回显 ok 与 VM-20-17-centos
```

- bridge 休眠/超时/回显错乱：让用户在 Xshell 标签按回车唤醒，仍不行让用户重跑 bridge.js，**不要自己换方案**。
- `xshell_exec` 回显是**整个终端屏幕缓冲**（含历史），过滤靠命令里带 `grep`/`tail`，不要试图整屏解析。
- 中断卡住的命令：`xshell_send({ sessionId, text: "\u0003", appendEnter: false })`（等价 Ctrl+C）。

## 阶段 1：判断当前进度（幂等路由）

```bash
docker ps -a --format '{{.Names}} {{.Status}}' | grep gitea
grep '^INSTALL_LOCK' /opt/gitea/gitea/conf/app.ini 2>/dev/null
```

| 状态 | 跳到 |
| --- | --- |
| 无 gitea 容器 | 阶段 2 |
| 容器在，`INSTALL_LOCK` 不存在或 false | 阶段 3（等用户向导） |
| `INSTALL_LOCK = true`，还没配 SSH（`grep START_SSH_SERVER` 无） | 阶段 4 |
| SSH 配好（`SSH_LISTEN_PORT = 2222`），密钥没注入 | 阶段 5 |
| 全部就绪 | 阶段 6 直接验证 |

## 阶段 2：安装（新装才跑）

```bash
mkdir -p /opt/gitea && docker run -d --name gitea --restart unless-stopped -p 3000:3000 -p 2222:2222 -v /opt/gitea:/data gitea/gitea:latest
```

**首次安装的映射一步到位带上 `-p 2222:2222`**，避免装完再重建容器。验证：`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/` 期望 200（此时是安装向导页）。

**Gate 1（用户操作）**：提醒用户在腾讯云控制台安全组放行 TCP 3000 与 2222 入站。agent 无法代做；不开 3000 用户打不开向导页。

## 阶段 3：等待用户网页向导（Gate 2，硬 gate）

指引用户访问 `http://101.33.255.175:3000`，建议值（站名、管理员密码由用户本人决定，agent 不代填）：

- 数据库选 **SQLite3**（个人用足够，不额外加容器）
- 「Gitea 基础 URL」填 `http://101.33.255.175:3000/`（默认 localhost 会导致克隆地址错误）
- 展开「管理员帐号设置」当场建管理员，避免首个注册者被抢

**完成检测**（不要高频死轮询；指引用户后让用户说「装好了」，或 20~30 秒一次低频探测、最多约 5 分钟）：

```bash
grep '^INSTALL_LOCK' /opt/gitea/gitea/conf/app.ini   # = true 即完成
```

## 阶段 4：配置内置 SSH（2222）

向导生成的 app.ini 默认 `SSH_PORT = 22` 且无 `START_SSH_SERVER`，直接改（sed 用 `|` 分隔符、全 ASCII）：

```bash
sed -i 's|^DOMAIN = .*|DOMAIN = 101.33.255.175|; s|^SSH_DOMAIN = .*|SSH_DOMAIN = 101.33.255.175|; s|^SSH_PORT = .*|SSH_PORT = 2222|' /opt/gitea/gitea/conf/app.ini
sed -i 's|^SSH_LISTEN_PORT = .*|SSH_LISTEN_PORT = 2222\nSTART_SSH_SERVER = true|' /opt/gitea/gitea/conf/app.ini
grep -E '^(DOMAIN|SSH_DOMAIN|SSH_PORT|SSH_LISTEN_PORT|START_SSH_SERVER)' /opt/gitea/gitea/conf/app.ini
```

改完必须重建容器加载映射与配置（`docker rm -f gitea` 会被桥接判危险命令，需 `allowDangerous: true`；数据在 /opt/gitea 卷，安全）：

```bash
docker rm -f gitea && docker run -d --name gitea --restart unless-stopped -p 3000:3000 -p 2222:2222 -v /opt/gitea:/data gitea/gitea:latest
```

验证（两条都要过）：

```bash
timeout 5 bash -c 'exec 3<>/dev/tcp/127.0.0.1/2222; head -c 40 <&3'   # 期望 SSH-2.0-Go
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/         # 期望 200
```

## 阶段 5：注入本地公钥

1. 本地读公钥：`cat ~/.ssh/*.pub`（确认有 `id_ed25519.pub` 或 `id_rsa.pub`）。
2. 服务器上查管理员用户名（**必须 `-u git`**，root 会被 `mustNotRunAsRoot` 拒绝）：

```bash
docker exec -u git gitea gitea admin user list
```

3. 生成临时 token（名字 ASCII，用完提醒用户删）：

```bash
docker exec -u git gitea gitea admin user generate-access-token -u <管理员用户名> -t localkey-setup
# 回显 "Access token was successfully created: <token>"
```

4. **长行拆开发送**（Xshell 丢字符规则）：先单独发 `K='<公钥整行>'`（同一交互 shell 变量跨调用保留），再发 curl。POST 必须带 `title`，只带 `key` 会报 `[Title]: Required`：

```bash
curl -s -X POST -H 'Authorization: token <token>' -H 'content-type: application/json' -d "{\"title\":\"<名字>\",\"key\":\"$K\"}" http://127.0.0.1:3000/api/v1/admin/users/<用户名>/keys
```

返回含 `"key_type":"user"` 的完整对象即成功。**`/opt/gitea/git/.ssh/authorized_keys` 保持 0 字节是正常的**——内置 SSH 服务直接查数据库认证，不看这个文件。

## 阶段 6：本地收尾与端到端验证

本地 `~/.ssh/config` 确保有一段（IdentityFile 按实际找到的密钥写）：

```
Host 101.33.255.175
  HostName 101.33.255.175
  Port 2222
  User git
  IdentityFile ~/.ssh/id_ed25519
  AddKeysToAgent yes
```

端到端测试（BatchMode 避免卡交互）：

```bash
ssh -o BatchMode=yes -o ConnectTimeout=8 git@101.33.255.175
```

| 回显 | 结论 |
| --- | --- |
| `Hi there ... You've successfully authenticated` | 全通，完成 |
| `Connection timed out` | 安全组没开 2222，回 Gate 1 提醒用户 |
| `Permission denied (publickey)` | 密钥没注入或注错账号，回阶段 5 |

完成定义：本地 SSH 认证通过，或 `git clone git@101.33.255.175:<用户>/<仓库>.git` 实际可用（config 已带端口，ssh:// 带端口长地址也等价可用）。

## 排障速查

- **容器崩 + HTTP 000**：`docker logs gitea` 查 `bind: permission denied`——容器内绑了 22（非 root 用户绑特权端口失败会把进程带崩）。改 `SSH_LISTEN_PORT = 2222` + 映射 `-p 2222:2222` 重建。
- **服务器本机连自己的公网 IP 也超时**：腾讯云 NAT 下本机访问公网 IP 依然过安全组，属正常现象，指向安全组未放行。
- **服务器上 `ssh git@127.0.0.1 -p 2222` 报 `Permission denied (publickey)`**：服务健康、只差匹配密钥，预期现象，不是故障。

## 硬性禁忌

1. **容器内外 SSH 端口一律 2222**。宿主机 22 被系统 sshd 占用；容器内 gitea 进程非 root，绑 22 必崩（见排障第 1 条），没有任何理由用 22。
2. **不动 aihot compose 栈**（`aihot-*` 容器、8300、5432），发布走 docker-publish skill。
3. **`docker rm -f gitea` 重建前确认数据卷挂载在**（`-v /opt/gitea:/data`）；删 `/opt/gitea` 数据目录 = 清库删仓，必须用户明确同意。
4. 经 Xshell 发送的服务器命令只用 ASCII；sed 用 `|` 做分隔符；**单行不超 200 字符**，超了拆成变量赋值 + 引用两步发。
5. CLI 命令一律 `docker exec -u git`，不要用默认 root。
6. 临时 token 无法经 API 自删（token 管理 API 要账号密码），收尾时提醒用户在网页「设置 → 应用」删除 `localkey-setup`。
7. 安全组、向导表单里的密码与站名由用户本人决定和操作，agent 只给建议值，不代填不代开。
