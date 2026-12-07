# AIGameHot CentOS 部署兼容性检查

> 目的：确认项目能否部署在 CentOS 服务器上，以及两条部署路径（Docker / 裸机）各自的要求与风险。
> 日期：2026-12-07。结论：**可以部署，但 CentOS 版本决定路径——推荐 Docker，裸机需要 CentOS Stream 9+（EL9）**。

## 一、结论速览

| 部署方式 | CentOS 7（glibc 2.17, EOL） | CentOS Stream 9 / RHEL 9（glibc 2.34） | 说明 |
|---|---|---|---|
| **Docker Compose（官方推荐）** | ⚠️ 可行但 CentOS 7 的 Docker 版本偏旧，风险自担 | ✅ 完全可行 | 镜像自带全部依赖，宿主机只需要 Docker |
| **裸机（systemd + Node + PG）** | ❌ 不可行 | ✅ 可行 | Node 24 / PG 17 / sharp 的 glibc 要求卡死 el7 |

**关键判断：如果服务器是 CentOS 7，先升级到 EL9（或换 Rocky/Alma 9），否则两条路都走不通。**

## 二、项目运行环境要求（从代码与文档核实）

| 项 | 要求 | 出处 |
|---|---|---|
| Node.js | ≥ 24.22.1（`package.json` engines；24.11 是 deploy.md 的旧口径） | package.json |
| PostgreSQL | 16 或 17（17 是 compose 配套） | docs/deploy.md |
| 操作系统 | Linux 或 macOS（Windows 需 WSL2）——**Linux 是官方一等公民** | docs/deploy.md |
| 时区 | pg-boss cron 显式 `tz: Asia/Shanghai`，宿主机时区无关 | worker/schedules.ts:73 |
| 外部命令 | `ffmpeg`（GIF→MP4 转码，可选功能）与 `pg_dump`（每日备份，可选功能）；不装对应降级不崩 | images.ts / backup.ts |
| 出站网络 | `EGRESS_PROXY_URL` 可选（国内服务器直连 GitHub/采集目标时才需要代理；服务器在国内云上一般不需要） | config.ts |
| 硬件 | 云服务器 ≥ 2 核 4 GB（构建镜像需要） | docs/deploy.md |

## 三、逐项兼容性核实（针对 CentOS）

### 1. Node.js 24.22.1+（P0 硬要求）

- Node 24 官方二进制要求 **glibc ≥ 2.28**（即 RHEL/CentOS EL8+）。
- **CentOS 7（glibc 2.17）装不上官方 Node 24**；非官方重编译版不受支持，不建议。
- **EL9（CentOS Stream 9 / Rocky 9 / Alma 9）**：`dnf module install nodejs:24` 或 NodeSource 仓库直接可用。
- 本机 Windows 24.18 已经出现 engines 告警（要求 24.22.1）——服务器上务必装 **24.22.1+**，不要用系统仓库里偏旧的版本。

### 2. PostgreSQL 17（P0 硬要求）

- PGDG 官方仓库支持 **EL8/EL9**；CentOS 7 的 PGDG 已 EOL。
- 服务器时区不需要改：pg-boss cron 与日报编排显式使用 `Asia/Shanghai`（`tz` 参数与 SQL `AT TIME ZONE`），宿主机 `TZ` 无关。但建议服务器仍设 `timedatectl set-timezone Asia/Shanghai`，让日志时间与业务时间一致，排查问题省事。

### 3. 原生模块 sharp（P1 注意）

- `sharp 0.35.5`（图片处理）发布预编译的 linux-x64 glibc 二进制：**EL9 可直接 `npm ci`**，无编译链要求。
- **CentOS 7（glibc 2.17）无法使用这些预编译产物**——又一处卡死 el7 的依赖。

### 4. 运行期外部命令（P2 可选）

- `ffmpeg`：GIF 转 MP4 分享视频用（`media/images.ts`）。缺失时该功能报错，不影响核心链路。EL9 通过 EPEL/RPM Fusion 安装。
- `pg_dump`：每日备份用（`operations/backup.ts`），版本与 PG 服务器一致（装 `postgresql17-server` 时自带）。缺失时备份任务报 ENOENT，核心不受影响。

### 5. Windows 专属代码（已核实无残留风险）

- 开发期所有 Windows 专属修复（SIGTERM 语义、懒加载封面、backup 的 pg_dump 探测 skip）在 Linux 上都会按"真跑"路径执行——这些路径本来就是 Linux 优先设计的。
- 代码中唯一的平台分支是 `jobs/runs.ts`：`linux` 读 `/proc`（内核自动支持）、`darwin` 用 `ps`、其他平台返回 undefined 优雅降级——**Linux 是实现最完整的分支**。

## 四、两条部署路径

### 路径 A：Docker Compose（官方推荐，CentOS 上最省心）

```bash
# Docker CE + Compose v2 插件（compose 文件是 v2 spec，无 version 字段）
# CentOS Stream 9 官方仓库或 Docker 官方 yum 源均可
sudo dnf install -y docker-ce docker-compose-plugin   # 用 Docker 官方源
sudo systemctl enable --now docker

git clone <你的仓库> aigamehot && cd aigamehot
# 服务器上没有 Node 也可以：复制 .env.example 为 .env 手填（init-env.ts 需要 Node）
cp .env.example .env
# 填 ADMIN_PASSWORD / SESSION_SECRET / IMG_PROXY_SIGN_SECRET / POSTGRES_PASSWORD（openssl rand -hex 32）/ LLM_API_KEY
# SITE_URL 改为读者实际访问地址
docker compose up -d --build
docker compose exec setup sh -c 'true'   # setup 服务会在首次 up 时自动跑迁移+种子
```

- 镜像 `node:24-trixie-slim` 自带 Node 24.22+ 与 glibc，宿主机版本无关。
- 国内构建慢：`docker compose build --build-arg NPM_REGISTRY=https://registry.npmmirror.com`。
- 国内云服务器采集出站一般不需要 `EGRESS_PROXY_URL`（那是我本机的代理配置，服务器上不要复制这一行）。
- HTTPS：`SITE_DOMAIN=你的域名 docker compose --profile https up -d --build`（Caddy 自动签发）。
- 数据持久化：compose 卷 `db`（数据）与 `data`（分享图等），升级镜像不丢数据；备份用 worker 的每日 backup（需 S3 兼容存储配置）或手动 `pg_dump`。

### 路径 B：裸机 systemd（EL9）

1. 安装 Node 24.22.1+（NodeSource）与 PostgreSQL 17（PGDG）。
2. `npm ci && npm run build -w @aihot/web`。
3. `.env` 配 `DATABASE_URL` / `SITE_URL` / `ADMIN_PASSWORD` 等。
4. 用 `scripts/migrate.ts` 跑迁移，然后按 deploy.md 的 systemd 模板（文档第 314 行起）挂 `api` / `worker` / `web` 三个服务。
5. `ffmpeg`（可选）与 `pg_dump`（备份用，装 postgresql17 客户端）按需补。

## 五、风险与注意

| 级别 | 事项 |
|---|---|
| P0 | **CentOS 7 已 EOL**：Node 24 / PG 17 / sharp 预编译全部不可用。CentOS 7 上没有合规部署路径，建议 Rocky/Alma 9 或先迁移系统 |
| P1 | Node 版本必须 ≥ 24.22.1（engines 硬要求，24.18 有告警） |
| P1 | 采集出站：国内服务器直连 GitHub/itch.io 可能超时（我本机靠代理）；`EGRESS_PROXY_URL` 服务器上一般留空，超时的信源会显示健康失败（不崩） |
| P2 | `ffmpeg` 不装则 GIF 分享视频功能降级；`pg_dump` 不装则备份功能不可用（可选） |
| P2 | selinux 开启时 Docker 卷挂载可能需要 `:z` 标记——compose 文件未带，遇到权限报错再处理 |

## 六、建议动作

1. **确认 CentOS 版本**：`cat /etc/centos-release`。是 7 → 先升级系统或换 Rocky/Alma 9；是 Stream 9 → 直接可用。
2. **优先 Docker Compose 路径**：依赖全部容器化，宿主机只维护 Docker，升级回滚都干净。
3. 部署后跑一遍 `docs/testing.md` 的验收清单（docs/ 目录有现成文档）。

## 引用

- docs/deploy.md（官方部署文档，含 systemd 模板与 HTTPS 配置）
- docs/testing.md（验收清单）
- Dockerfile（node:24-trixie-slim 基础镜像，依赖全部容器内自带）
