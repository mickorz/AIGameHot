# 模式 B：Windows / Mac 本机安装与配对

目标：在本机装好 Syncthing 客户端（Windows 用 SyncTrayzor 便携版，Mac 用 syncthing-macos），与服务器完成设备配对和文件夹共享。先读 `references/pitfalls.md`。

前置：服务器端已按模式 A 部署完成，已知服务器 IP、服务器设备 ID、服务器 API key（在 `/data/syncthing/config/config.xml`）。

## Windows：SyncTrayzor 便携版

### 安装

1. **拒绝任何 `setup.exe` 安装包**（Syncthing 官方只发 zip；无签名安装器是假的，会报错还可能有毒）。
2. 从官方 GitHub 下载便携版（走代理 + 校验，见 pitfalls 第 1 节）：

```bash
cd /c/Users/<用户名>/Downloads
URL="https://github.com/canton7/SyncTrayzor/releases/download/v1.1.29/SyncTrayzorPortable-x64.zip"
curl -s --max-time 30 "https://gh-proxy.com/https://api.github.com/repos/canton7/SyncTrayzor/releases/tags/v1.1.29"   # 先拿资产清单和 sha512sum.txt.asc
curl -L --max-time 120 -o SyncTrayzorPortable-x64.zip "https://gh-proxy.com/$URL"
# sha512sum.txt.asc 是多行文件，按资产名列取对应行比对（下载的 zip 哈希必须能在官方校验文件中找到对应行）
```

3. 解压并启动（zip 内自带一层目录）：

```bash
powershell -NoProfile -Command "Expand-Archive -Force -Path '<下载路径>\SyncTrayzorPortable-x64.zip' -DestinationPath 'D:\Tools\SyncTrayzor'"
cd "/d/Tools/SyncTrayzor/SyncTrayzorPortable-x64" && cmd //c "start SyncTrayzor.exe"
```

4. 关键路径：Syncthing home 在 `<解压目录>\data\syncthing\`，其下 `config.xml` 有 API key，`syncthing.log` 是日志。GUI 在 `http://localhost:8384`。

### 升级内置 syncthing（推荐，一次性）

SyncTrayzor 自带 2021 年的 v1.18.1。**不要用它的内置升级**——会升到 v2 导致起不来（见 pitfalls 第 6 节）。手动换成 v1 系列最新版（v1.30.0 实测可用，与服务器 v2.x 协议互通）：

```bash
# 1. 下载官方 syncthing-windows-amd64-v1.30.0.zip（代理+sha256sum.txt.asc 校验，方法同上）
# 2. 解压出 syncthing.exe
# 3. 停 SyncTrayzor，换二进制，禁止它的升级器
powershell -NoProfile -Command "Stop-Process -Name SyncTrayzor,syncthing -Force -ErrorAction SilentlyContinue"
mv <data目录>/syncthing.exe <data目录>/syncthing.exe.v2-incompatible   # 若存在升级残留的 v2
cp /tmp/st130/syncthing.exe <data目录>/syncthing.exe
sed -i 's|<SyncthingDenyUpgrade>false</SyncthingDenyUpgrade>|<SyncthingDenyUpgrade>true</SyncthingDenyUpgrade>|' <data目录>/config.xml
# 4. 重新启动 SyncTrayzor，日志应显示 v1.30.0 并连上服务器
```

### 本机 REST 配置

```bash
KEY=<本机APIKEY>   # data/syncthing/config.xml 里的 apikey
mkdir -p /d/Knowledge   # 或用户的 vault 路径
# 本机设备 ID
curl -s -H "X-API-Key: $KEY" http://localhost:8384/rest/config | grep -o '"deviceID": *"[^"]*"' | head -1
# 添加服务器设备（固定地址，不依赖发现）
curl -s -X POST -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
 -d '{"deviceID":"<服务器设备ID>","name":"tencent-knowledge","addresses":["tcp://<IP>:22000"]}' \
 http://localhost:8384/rest/config/devices
# 添加 knowledge 文件夹（devices 同时写本机 ID 和服务器 ID）
curl -s -X POST -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
 -d '{"id":"knowledge","label":"Knowledge","path":"<本地路径Windows斜杠>/","type":"sendreceive","devices":[{"deviceID":"<本机ID>"},{"deviceID":"<服务器ID>"}],"versioning":{"type":"staggered","params":{"maxAge":"7776000"}},"fsWatcherEnabled":true,"autoNormalize":true}' \
 http://localhost:8384/rest/config/folders
```

**指向前必须先建 `.stfolder` 标记**（`mkdir -p <本地路径>/.stfolder`），否则文件夹进 error 状态。若已 error，补建标记后重扫；重扫无效就用暂停/恢复强制重启文件夹（见 pitfalls 第 5 节）。

## Mac：syncthing-macos

### 安装（终端全程可完成，无需点击 GUI）

```bash
# 1. 确认芯片架构选资产：Apple Silicon 用 arm64，Intel 用 x64
uname -m
# 2. 从官方 releases 下载（国内网络走同一 gh-proxy 代理 + 官方校验文件核对，见 pitfalls 第 1 节）
#    资产形如 Syncthing-arm64.dmg / Syncthing-x64.dmg，清单见 releases API
curl -L --max-time 300 -o /tmp/Syncthing.dmg \
  "https://gh-proxy.com/https://github.com/syncthing/syncthing-macos/releases/download/<版本>/Syncthing-<arm64|x64>.dmg"
# 3. 挂载、拷入应用程序、卸载、启动
hdiutil attach /tmp/Syncthing.dmg
cp -R "/Volumes/Syncthing/Syncthing.app" /Applications/
hdiutil detach "/Volumes/Syncthing"
open /Applications/Syncthing.app
```

首次启动 macOS 可能弹“未公证开发者”提示：系统设置 -> 隐私与安全性 -> 仍要打开（需用户点一次）。

### 本机凭据与配置

- API key 与配置：`~/Library/Application Support/Syncthing/config.xml`（与 Windows 的 data 目录不同）
- GUI/API：`http://localhost:8384`（和 Windows 相同）
- 设备 ID：`curl -s -H "X-API-Key: $KEY" http://localhost:8384/rest/config | grep -o '"deviceID": *"[^"]*"' | head -1`
- 本地同步目录用 `~/Knowledge`；若目录已存在，先 `mkdir -p ~/Knowledge/.stfolder`
- JSON 编辑：macOS 自带 python3，可直接 `python3 -c` 改 JSON，不需要 node/cygpath（那是 Windows Git Bash 的坑）

配对步骤与 Windows 完全一致（下方共用流程），仅路径和 config 位置不同。首次配对后 Mac 从服务器拉全量约 1.3GB，视带宽需要几分钟到几十分钟。

## 配对：服务器端添加客户端设备并共享

服务器没有 python3/jq，改 JSON 的可靠做法：把文件夹配置拉到本机用 node 改好再 PUT 回去（node 的路径必须 `cygpath -w` 转换，见 pitfalls 第 3 节）。

```bash
# 1. 添加客户端设备
ssh -p <端口> -i <密钥> root@<IP> 'curl -s -X POST -H "X-API-Key: <服务器APIKEY>" -H "Content-Type: application/json" \
 -d "{\"deviceID\":\"<客户端设备ID>\",\"name\":\"<客户端名>\",\"addresses\":[\"dynamic\"]}" \
 http://127.0.0.1:8384/rest/config/devices'

# 2. 拉取文件夹配置
ssh ... 'cat /data/syncthing/...'   # 或直接 curl REST 拿 /rest/config/folders 存到本地 /tmp/folders.json
# 3. 本机用 node 往 knowledge.devices 数组追加客户端设备
node -e "..." "$(cygpath -w /tmp/folders.json)" "$(cygpath -w /tmp/folders.new.json)"
# 4. PUT 回去（PUT 是全量替换）
ssh ... 'curl -s -X PUT -H "X-API-Key: <服务器APIKEY>" -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:8384/rest/config/folders' < /tmp/folders.new.json
```

## 验证（完成标准）

```bash
# 两端各自执行：连接已建立 + 文件夹同步完成
curl -s -H "X-API-Key: $KEY" http://localhost:8384/rest/system/connections | grep -o '"connected": *[a-z]*'
curl -s -H "X-API-Key: $KEY" "http://localhost:8384/rest/db/status?folder=knowledge" | grep -oE '"(state|needBytes)": *("[^"]*"|[0-9]+)'
```

- [ ] 两端 connections 对对方 `connected: true`
- [ ] 两端文件夹 `state: idle` 且 `needBytes: 0`
- [ ] 首次同步大目录（GB 级）需要较长时间，属正常；增量改动秒级
- [ ] 建议用户在 Obsidian 设置里排除 `.stfolder` 和 `.stversions` 目录
