# Getting Started

## Prerequisites

- Node.js >= 24（建议通过 nvm 安装）
- PostgreSQL 17（可用 Docker Compose 起）
- Git（克隆后需要拉取 thirdparties 子模块）

## Install

```bash
git clone https://github.com/mickorz/AIGameHot.git
cd AIGameHot
git submodule update --init --recursive   # 拉取 thirdparties/AIHOT 参考项目
npm install
cp .env.example .env                      # 配置数据库连接与模型 Key
docker compose up -d                      # 起 PostgreSQL（或使用本机实例）
npm run db:migrate                        # 初始化数据库表结构
```

## Verify

```bash
curl -s http://localhost:3000    # dev 服务起后期望返回页面（非 5xx）
```

## First Run

```bash
npm run dev:api      # API 服务
npm run dev:worker   # 采集/精选任务进程
npm run dev:web      # 前台站点
```

打开 http://localhost:3000，看到游戏行业热点列表即为跑通。首次运行需先在后台配置游戏行业信源，等待一轮采集与精选完成后即可看到内容。

## Next Steps

- 配置信源与模型 Key：[configuration.md](configuration.md)
- 常见任务（添加信源、更新参考项目）：[how-to-guides.md](how-to-guides.md)
- 安装后验收：[testing.md](testing.md)
