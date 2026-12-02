# Contributor Guide

> 开发过程文档（设计、计划、踩坑）一律放 `dev-docs/` 并随仓库入库；本页只讲读者向约定。

## Environment & Common Commands

环境要求见 [getting-started.md](getting-started.md)。常用命令：

| 命令 | 作用 |
|---|---|
| `npm run dev:web` | 起前台站点 |
| `npm run dev:api` | 起 API 服务 |
| `npm run dev:worker` | 起采集/精选任务进程 |
| `npm run db:migrate` | 执行数据库迁移 |
| `npm run typecheck` | 全量类型检查 |
| `npm run test` | 单元与集成测试 |

## Architecture at a Glance

参考 AIHOT 的分层结构，本仓库采用 apps/packages 单仓库分层：

```text
apps/       L5 应用装配（api / web / worker，只装配不实现业务）
packages/   L1-L4 能力模块（一包一职责）
tests/      契约测试（分层守卫强制 import 方向）
```

依赖方向：只能向下 import（L5 → L4 → L3 → L2 → L1），同层可互通；`tests/contract/layer-guard.test.ts` 自动守护。

第三方参考项目 AIHOT 在 `thirdparties/AIHOT`（只读），借鉴其信源采集、精选打分、聚簇与日报生成框架；引入与复用规则见 `thirdparties/REFERENCES.md`。

## Tests

- 提交前跑 `npm run typecheck` 与 `npm run test`。
- 触及 UI 的改动需做浏览器实机自测（见 `.claude/skills/browser-selftest/`）。

## Local Development Loop

1. 从 `main` 拉出功能分支。
2. 开发并自测（typecheck / test / 实机自测）。
3. 更新 `dev-docs/progress/` 相关进度文档。
4. 提交 PR，合并前保持检查全绿。

## Release

项目尚未发布。发布流程确定后在此补充（镜像构建、数据库迁移检查、回滚预案）。
