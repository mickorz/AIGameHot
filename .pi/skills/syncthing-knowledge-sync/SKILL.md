---
name: syncthing-knowledge-sync
version: 1.0.0
display_name: 知识库 Syncthing 同步部署
display_name_en: Knowledge Sync Deployment via Syncthing
description: >
  部署和维护 Obsidian 知识库的 Syncthing 三端同步（腾讯云服务器 + Windows + Mac）。
  覆盖 Xshell SSH 授权接入、服务器 Docker 部署、Windows SyncTrayzor 安装配置、
  Mac syncthing-macos 安装、设备配对与文件夹共享、同步状态诊断与收尾验证。
  Use when 用户要求部署知识库同步、在服务器安装 Syncthing、安装配置 SyncTrayzor、
  添加同步设备并配对、排查同步卡住或不完成、处理文件名过长同步失败。
description_zh: >-
  部署和维护 Obsidian 知识库的 Syncthing 三端同步（腾讯云服务器加 Windows 加 Mac）。
  覆盖 Xshell SSH 授权接入、服务器 Docker 部署、Windows SyncTrayzor 安装配置、
  Mac syncthing-macos 安装、设备配对与文件夹共享、同步状态诊断与收尾验证。
  当用户要求部署知识库同步、在服务器安装 Syncthing、安装配置 SyncTrayzor、
  添加同步设备并配对、排查同步卡住或不完成、处理文件名过长同步失败时使用。
description_en: >-
  Deploy and maintain Syncthing-based knowledge-base sync across a Tencent Cloud
  server, Windows, and Mac. Covers Xshell SSH bootstrap, server-side Docker
  deployment, Windows SyncTrayzor setup, Mac syncthing-macos setup, device pairing,
  folder sharing, and sync status diagnosis. Use when the user asks to deploy
  knowledge-base sync, install Syncthing on a server, set up SyncTrayzor, add and
  pair sync devices, or troubleshoot stuck or incomplete sync.
---

# 知识库 Syncthing 同步部署

把 Obsidian 知识库通过 Syncthing 做成三端同步：腾讯云服务器（Docker，24 小时中继）+ Windows + Mac。所有命令均来自一次完整成功的部署实践（CentOS 7 + Docker 26 + Syncthing v2.2.0 服务端 / SyncTrayzor + Syncthing v1.30.0 客户端）。

## 什么时候用

- 部署 Syncthing 知识库同步（全新或新增一端）
- 服务器端安装配置（Xshell + 腾讯云 CentOS）
- Windows / Mac 本机安装软件并配置同步
- 已有部署上加新设备、共享文件夹
- 排查：页面打不开、同步一直不完成、文件名过长失败

## 不负责

- 网盘、FTP 等其他同步方案的选型与部署
- Syncthing 之外的数据备份策略执行（备份任务只给建议不代建）
- 腾讯云控制台操作（安全组必须用户本人开放，Agent 无权限）

## 全局规则（两个模式都必须遵守）

1. **下载校验**：任何二进制只从官方 GitHub releases 下载；国内网络用 `https://gh-proxy.com/<完整GitHub URL>` 代理，但必须用官方签名校验文件（`sha256sum.txt.asc` / `sha512sum.txt.asc`）核对哈希。详见 pitfalls 第 1 节。
2. **拒绝安装器**：Syncthing 官方从不发布 `setup.exe` 安装包，只有 zip。遇到无签名的安装器一律拒绝运行。
3. **密码不进对话**：服务器密码不要让用户发到对话里。用"Xshell 粘贴一条公钥授权命令"的方式拿到 SSH 访问。
4. **显式指定端口**：连接服务器必须显式 `-p` 指定端口。本机 `~/.ssh/config` 可能存在劫持该 IP 端口的 Host 块（踩过：配置把 22 改写成 2222 导致一直 Permission denied）。
5. **完成判定**：同步是否完成只看两端 REST 的 `needBytes == 0` 且 `state == "idle"`（GUI 上是 Global State 等于 Local State）。**不要按文件个数比对**（`.stversions` 归档和 `.stfolder` 标记会让个数永远对不上）。
6. **Windows shell 环境**：当前是 Git Bash（路径 `/c/...` 不是 `/mnt/c/...`）；node 解析 `/tmp` 会错位，传给 node 的路径必须先 `cygpath -w`；中文或含零宽字符的文件名操作不要用 Git Bash 的 find/mv，用 PowerShell（UTF-8 BOM 脚本）。

## 模式路由

| 用户场景 | 模式 | 流程文件 |
|---------|------|---------|
| 在腾讯云服务器部署 Syncthing（含 Xshell 授权接入） | 模式 A | references/server-deploy-flow.md |
| Windows / Mac 本机安装软件并配置同步配对 | 模式 B | references/client-setup-flow.md |

两个模式开始前都先读 `references/pitfalls.md`（全部是本次实践真实踩过的坑）。

模式 A 和模式 B 可独立执行，也可按 A 到 B 顺序完成整套三端部署。已有部署加新设备时直接进入模式 B 的配对环节。

## 输入

| 输入 | 必需 | 说明 |
|------|------|------|
| 服务器 IP / SSH 端口 / 用户 | 模式 A | 可从 Xshell 会话文件读取（见流程） |
| 同步文件夹 ID 和本地路径 | 模式 B | 本项目约定：id=`knowledge`，Windows 端为 Obsidian vault 路径 |
| 新客户端设备 ID | 模式 B 加设备 | 从客户端 GUI 或 REST 读取 |

## 输出与完成标准

模式 A 完成：容器 healthy、`/data/knowledge` 就绪、文件夹配置含 90 天 Staggered 版本控制、8384 仅绑定 127.0.0.1、22000 TCP+UDP 外网可达（安全组已由用户开放并经 `/dev/tcp` 验证）。

模式 B 完成：两端 `system/connections` 显示 connected、两端文件夹 `needBytes == 0` 且 `state == idle`。

## References

- [server-deploy-flow.md](references/server-deploy-flow.md) — 模式 A：SSH 接入、服务器部署、REST 配置、安全组
- [client-setup-flow.md](references/client-setup-flow.md) — 模式 B：Windows/Mac 安装、配对、验证
- [pitfalls.md](references/pitfalls.md) — 踩坑清单：下载校验、端口劫持、编码、文件名长度、恢复手段
