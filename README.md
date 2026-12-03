# AIGameHot

参考 [AIHOT](https://github.com/KKKKhazix/AIHOT) 构建的游戏行业热点平台：每天从一批游戏行业信源收资料，用大模型先筛一遍、再独立打两次分，挑出真正值得看的内容，聚成事件、按热度排序，每天自动产出一份游戏行业日报。

## 概述

把 AIHOT 的「自己找热点、自己写日报」框架落到游戏行业：换上游戏行业的信源与精选标准，它就是你的游戏热点站。

- 信源采集：聚合游戏行业媒体、厂商公告、社区等多路信源
- AI 精选：大模型初筛 + 独立两轮打分，挑出真正值得看的内容
- 事件聚簇：同一事件的多来源报道聚为一条，按讨论热度排序
- 日报生成：每天自动产出中文标题与摘要的游戏行业日报
- 网站与后台：浏览热点与日报的前台，及信源与精选流程的后台管理

## 快速开始

> 项目处于起步阶段，工程骨架正在搭建中，以下为目标形态的最小路径。

### 环境要求

- Node.js >= 24
- PostgreSQL 17
- Docker Compose（可选，用于起数据库）

### 安装与运行

```bash
npm install
docker compose up -d          # 起数据库
cp .env.example .env          # 配置信源与模型 Key
npm run dev:web               # 起前台
npm run dev:api               # 起 API
```

打开 http://localhost:8300 查看热点与日报。

## 目录结构

```text
docs/               读者向文档
dev-docs/           开发过程文档（随仓库入库）
dev-examples/       开发期沙盒（随仓库入库，运行产物除外）
thirdparties/       第三方参考项目（AIHOT，只读参考）
thirdparties/REFERENCES.md  参考项目清单
apps/               交付单元（api / web / worker，只装配）
packages/           能力模块（一包一职责）
tests/contract/     分层守卫测试
```

## 相关文档

- 快速开始与配置详见 [docs/getting-started.md](docs/getting-started.md)（[中文](docs/zh-CN/getting-started.md)）
- 配置参考 [docs/configuration.md](docs/configuration.md)（[中文](docs/zh-CN/configuration.md)）
- 贡献指南 [docs/development.md](docs/development.md)（[中文](docs/zh-CN/development.md)）

## 致谢

本项目以 [AIHOT](https://github.com/KKKKhazix/AIHOT)（MIT License）为参考基础，信源采集、精选打分、聚簇与日报生成的框架思想来自该项目，详见 [thirdparties/REFERENCES.md](thirdparties/REFERENCES.md)。
