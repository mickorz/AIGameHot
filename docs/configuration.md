# Configuration Reference

> 项目处于起步阶段，配置项以 `.env.example` 为准并随开发演进；本页持续更新。

## Configuration Fields

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `DATABASE_URL` | string | 无（必填） | PostgreSQL 连接串，如 `postgres://user:pass@localhost:5432/aigamehot` |
| `LLM_API_KEY` | string | 无（必填） | 大模型 API Key，用于信源筛选与打分 |
| `LLM_BASE_URL` | string | 供应商默认 | 大模型 API 地址（可选，兼容 OpenAI 接口格式） |
| `PORT` | number | `3000` | API/Web 服务监听端口 |
| `CRON_SCHEDULE` | string | 每日定时 | 采集与日报生成的定时计划（cron 表达式） |

游戏行业信源清单不在环境变量中维护，通过后台管理界面（或信源配置表）管理。

## Taking Effect & Verification

1. 修改 `.env` 后重启对应服务（`dev:api` / `dev:worker` / `dev:web`）。
2. 验证数据库连通：`npm run db:migrate`（幂等执行不报错即连通）。
3. 验证模型连通：后台触发一次手动精选，或查看 worker 日志无鉴权报错。

## Upgrade

拉取新代码后：

```bash
git pull
git submodule update --init --recursive
npm install
npm run db:migrate
```

## Uninstall

```bash
docker compose down        # 停数据库（加 -v 一并清数据卷）
rm -rf node_modules
```
