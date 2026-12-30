# 模式 A：服务器端部署（Xshell + 腾讯云 CentOS）

目标：在腾讯云 CentOS 服务器上用 Docker Compose 部署 Syncthing，配置 `/data/knowledge` 同步目录、90 天 Staggered 版本控制、GUI 仅本地监听。先读 `references/pitfalls.md`。

## Phase 0 拿到 SSH 访问

Agent 没有服务器密码，也不该要密码。标准做法是让用户在已连接的 Xshell 窗口里粘贴一条公钥授权命令。

1. 从 Xshell 会话文件读连接信息（密码是加密的，读不到也不用读）：

```bash
# 会话目录（Git Bash 路径），文件是 UTF-16LE，用 iconv 转
ls "/c/Users/<用户名>/Documents/NetSarang Computer/7/Xshell/Sessions/"*.xsh
iconv -f UTF-16LE -t UTF-8 "<会话.xsh>" | grep -E "^(Host|Port|UserName)="
```

2. 检查本机 `~/.ssh/config` 是否存在劫持该 IP 的 Host 块（改写 Port 或 User）。有则本次所有 ssh 命令显式带 `-p <真实端口>`。

3. 请用户在 Xshell 里粘贴执行（一行一条，给短命令防止粘贴被换行截断）：

```bash
echo '<本机公钥内容>' >> ~/.ssh/authorized_keys
chmod 700 ~/.ssh; chmod 600 ~/.ssh/authorized_keys
```

4. 验证（BatchMode 确保不会卡在密码交互）：

```bash
ssh -p 22 -o BatchMode=yes -o ConnectTimeout=8 -i ~/.ssh/id_ed25519 root@<IP> 'echo KEY_OK'
```

失败时按顺序排查：authorized_keys 内容、目录权限（700/600）、SELinux（`getenforce`，Disabled 则无关）、sshd 配置（`grep -Ei '^(AuthorizedKeysFile|PubkeyAuthentication|PermitRootLogin)' /etc/ssh/sshd_config`）。

## Phase 1 环境检查

```bash
ssh -p <端口> -i <密钥> root@<IP> '
cat /etc/os-release | head -2; uname -m
docker --version; docker compose version
ss -tlnp | grep -E ":8384|:22000" || echo "端口空闲"
df -h /; free -m | head -2; ls -ld /data 2>/dev/null || echo 无data目录'
```

判定：Docker + Compose 存在则用 Docker Compose；8384/22000 被占用则先和用户确认换端口。

## Phase 2 Docker Compose 部署

```bash
mkdir -p /data/syncthing /data/knowledge
cat > /data/syncthing/docker-compose.yml <<EOF
services:
  syncthing:
    image: syncthing/syncthing
    container_name: syncthing
    hostname: tencent-knowledge
    environment:
      - PUID=0
      - PGID=0
      - TZ=Asia/Shanghai
    volumes:
      - /data/syncthing:/var/syncthing
      - /data/knowledge:/var/syncthing/knowledge
    ports:
      - "127.0.0.1:8384:8384"
      - "22000:22000/tcp"
      - "22000:22000/udp"
    restart: unless-stopped
EOF
cd /data/syncthing && docker compose up -d
```

要点：
- 8384 映射到宿主机 `127.0.0.1`，GUI 只能走 SSH 隧道访问
- 配置生成在 `/data/syncthing/config/config.xml`（不是直接在挂载根下）

验证并读取凭据：

```bash
curl -s http://127.0.0.1:8384/rest/noauth/health          # {"status":"OK"}
grep -o "<apikey>[^<]*" /data/syncthing/config/config.xml | cut -d">" -f2
# 设备 ID 从 REST 拿（注意 JSON 冒号后带空格，grep 模式要写 *）：
curl -s -H "X-API-Key: <APIKEY>" http://127.0.0.1:8384/rest/config | grep -o '"deviceID": *"[^"]*"' | head -1
```

## Phase 3 REST 配置文件夹

用 PUT 全量替换文件夹列表（顺带删掉默认的 default 文件夹）。设备列表写自己即可，Syncthing 会自动补全本机 device ID。

```bash
APIKEY=<APIKEY>
curl -s -X PUT -H "X-API-Key: $APIKEY" -H "Content-Type: application/json" \
  -d '[{"id":"knowledge","label":"Knowledge","filesystemType":"basic","path":"/var/syncthing/knowledge","type":"sendreceive","devices":[{"deviceID":"<服务器自己ID>"}],"versioning":{"type":"staggered","filesystemType":"basic","params":{"maxAge":"7776000"}},"paused":false,"autoNormalize":true,"watchFs":true}]' \
  http://127.0.0.1:8384/rest/config/folders
```

要点：
- `maxAge` 单位是秒：90 天 = `7776000`
- `type: sendreceive` 即双向同步
- GUI 密码：GUI 只绑 127.0.0.1 + SSH 隧道可达，可不设；建议提示用户在 GUI 里自行设置

## Phase 4 安全组（必须用户本人操作）

腾讯云控制台安全组入站规则放行 **TCP 22000 和 UDP 22000**，来源 `0.0.0.0/0`。Agent 无控制台权限，必须明确告知用户并等确认。

用户确认后从本机验证：

```bash
timeout 6 bash -c "echo > /dev/tcp/<IP>/22000" 2>/dev/null && echo "TCP 22000 通了" || echo "不通"
```

## 完成标准

- [ ] 容器 `docker ps` 显示 healthy、`restart: unless-stopped`
- [ ] `/rest/noauth/health` 返回 OK
- [ ] knowledge 文件夹已配置、versioning 为 staggered 90 天
- [ ] `ss -tlnp`：8384 只在 127.0.0.1、22000 对外
- [ ] 安全组已开放并验证通过
