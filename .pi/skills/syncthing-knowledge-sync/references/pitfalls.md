# 踩坑清单（全部来自一次真实部署的失败与恢复记录）

## 1. 国内下载与校验

- `github.com` 主站直连被墙（HTTP 000），`api.github.com` 通但匿名限流（403）。代理可用 `https://gh-proxy.com/<完整GitHub URL>`，对下载和 API 都生效。
- **代理下载必须校验**。官方 releases 都带 GPG 签名的校验文件（`sha256sum.txt.asc` / `sha512sum.txt.asc`），下载它和资产一起比对。
- 校验文件的哈希清单可能有多行匹配同名模式（正文 + 签名重复块），比对逻辑要"下载文件的哈希能在官方清单对应资产行中找到"，不能简单取第一行。
- 资产大小可以先用 releases API 粗校验（字节级一致基本排除截断），但**最终判定只认哈希**。
- 反例：某第三方站点的 `syncthing-windows-setup-v2.1.1.exe`，4.3MB、无数字签名、官方从未发布过该形式。`Get-AuthenticodeSignature` 显示 NotSigned 即拒绝。

## 2. 本机 ssh config 劫持端口

`~/.ssh/config` 里存在 `Host <服务器IP>` 块时会改写 Port/User（本次实例：把 22 改成 2222 的 git 端口，导致密钥授权一直 Permission denied，而服务器端 authorized_keys 完全正确）。

排查顺序：先 `cat ~/.ssh/config` 查该 IP，ssh 命令显式 `-p`；确认失败再看服务器端 `authorized_keys` 内容、权限、SELinux、sshd_config。

## 3. Git Bash 环境（Windows）

- 路径前缀是 `/c/`、`/d/`、`/e/`，不是 WSL 的 `/mnt/c/`。用 `/mnt/c` 的检查会静默返回空。
- node.exe 不认 Git Bash 的 `/tmp`（会解析成 `E:\tmp`）。传给 node 的文件路径必须 `cygpath -w` 转成 Windows 路径。
- 服务器（CentOS）上没有 python3/jq 时，JSON 编辑的可靠做法：拉到本机用 node 改，改完 PUT 回去。
- 启动 GUI 程序用 `cmd //c "start 程序.exe"`（双斜杠防 Git Bash 转义）。

## 4. 中文与零宽字符文件名（同步失败的高频根因）

**现象**：Windows vault 里的文件在服务器端永远同步不过来，`needBytes` 卡在一个小数字，服务器日志报 `file name too long`，每 1-2 分钟重试一次永远失败。

**根因**：Windows NTFS 按 UTF-16 字符数限制文件名（255 字符），Linux ext4 按 UTF-8 字节数限制（255 字节）。中文每字 3 字节、零宽字符每字 3 字节，Windows 下合法的名字到 Linux 轻松超 255 字节。网页复制的标题常带几十个零宽字符（U+200B/U+200C/U+200D/U+FEFF 等）。

**修复**：重命名文件（内容不动），名字控制在 60 字节以内最安全。重命名后自动全网同步，旧名字进 `.stversions` 归档。

**操作红线**：含零宽字符的文件名会让 Git Bash 的 `ls` 排序崩溃（Invalid or incomplete multibyte）、`find -name` 匹配失灵、`mv` stat 失败，`LC_ALL=C` 只能救部分场景。**可靠方案是 PowerShell + UTF-8 BOM 脚本**：

```bash
printf '\xef\xbb\xbf' > /tmp/rename.ps1     # BOM 必须有，否则 PS5.1 按 ANSI 读中文变乱码
cat >> /tmp/rename.ps1 <<'EOF'
$f = Get-ChildItem -LiteralPath 'E:\目标目录' -Recurse -File | Where-Object { $_.Name -like '*特征词*' } | Select-Object -First 1
Rename-Item -LiteralPath $f.FullName -NewName '新名字.md'
EOF
powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /tmp/rename.ps1)"
```

## 5. 文件夹 error 状态与恢复

- 给 Syncthing 指向**已存在的目录**时，它不会自动建 `.stfolder` 标记（防误指路径的保护），文件夹会报 `folder marker missing` 进 error。先 `mkdir -p <路径>/.stfolder` 再重扫（`POST /rest/db/scan?folder=<id>`）。
- 如果重扫被静默忽略（日志无扫描记录、state 不变）：用 REST 把文件夹 `paused: true` PUT 后再 `paused: false` PUT，强制文件夹完整重启，扫描即可正常执行。

## 6. SyncTrayzor 与 Syncthing v2 不兼容

SyncTrayzor（2022 年停更）内置升级会把 syncthing 升到 v2.x，但它的启动器还在传 v2 已删除的参数，新进程无限报错 `unknown flag -n`，GUI 页面打不开，托盘进程活着但 syncthing 起不来。

恢复步骤：停 SyncTrayzor → 换成 v1 系列最新二进制（v1.30.0，与 v2 服务端协议互通）→ `data/config.xml` 里把 `<SyncthingDenyUpgrade>` 改为 `true` → 重启 SyncTrayzor。

诊断入口：`data\syncthing\syncthing.log` 尾部 + `netstat -ano | grep 8384` + 进程列表。二进制版本看 `syncthing.exe --version`。

## 7. 同步完成判定

- 唯一标准：两端 `GET /rest/db/status?folder=<id>` 的 `needBytes == 0` 且 `state == "idle"`；GUI 上对应 Global State 与 Local State 完全相等。
- `needBytes` 卡住不动且 state 为 idle 时，去另一端日志找 `Failed to sync`，常见根因就是第 4 节的文件名过长。
- **不要按文件数比对两端**：`.stversions` 归档、`.stfolder` 标记会让个数永远差几个。
- 首次 GB 级上传耗时取决于上行带宽，属正常；传输中 state 会显示 scanning/syncing。

## 8. REST API 细节

- `PUT /rest/config/folders` 是全量替换（可顺带删除默认文件夹）；`POST` 是追加单个。
- 给文件夹写 `devices` 时只写本机 ID 也会被 Syncthing 自动补全，但显式写全更稳。
- JSON 里冒号后带空格，grep 设备 ID 用模式 `'"deviceID": *"[^"]*"'`。
- 服务器端 config.xml 在挂载子目录 `<挂载点>/config/config.xml`，不在挂载根。
- v1 客户端（v1.30.0）与 v2 服务端（v2.2.0）协议互通实测无问题；v1 的一些 REST 端点（如 `/rest/db/errors`）在 v2 上路径不同，404 时改从 docker logs 找错误详情。
