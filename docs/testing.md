# Install & Run Acceptance Checklist

## Overview

从零安装到首次跑通 AIGameHot 的验收清单。逐项通过即认为环境就绪。

## Installation Checks

- [ ] `node -v` 输出 >= 24
- [ ] `git submodule status` 显示 `thirdparties/AIHOT`（前缀无 `-`，子模块已拉取）
- [ ] `npm install` 无错误退出
- [ ] `.env` 已配置 `DATABASE_URL` 与 `LLM_API_KEY`
- [ ] PostgreSQL 可连接（`npm run db:migrate` 幂等执行不报错）

## Smoke Test

- [ ] `npm run dev:api` 启动无报错，端口监听正常
- [ ] `npm run dev:worker` 启动无报错
- [ ] `npm run dev:web` 启动后 `curl http://localhost:8300` 返回页面（非 5xx）
- [ ] 后台可新增一个信源并手动触发采集
- [ ] 采集产生的条目进入筛选流程，前台出现热点列表

## Final Checklist

- [ ] `npm run typecheck` 通过
- [ ] `npm run test` 通过
- [ ] 前台页面浏览器打开无控制台报错
- [ ] README 快速开始步骤与本清单一致（文档与实现未漂移）
