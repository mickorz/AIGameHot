# Game Watch 14 天验证期（2026-12-08 起）

> Batch 0-4.1 工程闭环完成，功能冻结。本文件是验证期的观察计划与每周人工评估记录。
> 核心问题：**系统能否持续告诉我——下一款游戏，做什么类型更值得。**

## 观察指标（每日自动数据，14 天后汇总）

| 组 | 指标 | 观察目的 | 查询口径 |
|---|---|---|---|
| 数据质量 | 独立游戏实体数 | 实体归并是否可靠 | `SELECT count(*) FROM game_entities` |
| 数据质量 | 多日市场历史覆盖 | 市场评分是否逐渐稳定 | `SELECT count(*) FROM game_watch_scores WHERE market_score IS NOT NULL`（应随天数增长） |
| 数据质量 | 新闻有效关联数 | 新闻渠道是否有增量价值 | `SELECT count(*) FROM game_watch_news_links WHERE confidence >= 0.8` |
| 数据质量 | 有效玩法画像比例 | AI 是否真正理解游戏 | assessments 数 / market valid 数 |
| 趋势质量 | trend_candidate 数 | 是否有足够样本 | `genre_trend_snapshots` 按 status 计数 |
| 趋势质量 | emerging / cross_platform 数 | 多游戏同时增长 / 跨平台验证 | 同上 |
| 趋势质量 | 趋势持续天数 | 是否只是短期波动 | 组合连续出现在快照的天数 |
| 推荐质量 | 推荐方向数 | 能否产生可行动选题 | `/api/v1/watch` directions 数 |

## 每周人工评估（第 7 天、第 14 天各一次）

对当周 /watch 推荐的每个方向/游戏，人工打分（1-5）：

| 评估项 | 判断问题 |
|---|---|
| 市场热度 | 是否真的热门（对照平台榜单人工看） |
| 玩法吸引力 | 是否值得研究（自己是否想玩/想做） |
| 开发难度 | 是否适合小团队 |
| 同类竞争 | 该方向是否已经过度拥挤 |
| 开发意愿 | **是否愿意亲自做**（最终指标） |

记录位置：本文件下方按周追加。

## 结束产物（第 14 天）

Game Watch · 14 天验证报告（dev-docs/progress-result/）：
1. 数据是否可信（重复实体/画像污染/评分覆盖）
2. 趋势是否真实（连续增长组合 vs 单款假象）
3. 推荐是否有价值（人工评估汇总）
4. 下一步产品决策（是否进入 Game Opportunity、需要的能力）

## 验证期已知问题清单（不阻塞，后续处理）

| 级别 | 问题 | 位置 |
|---|---|---|
| P1 | heat 样本权重：历史多的游戏权重被放大——应先按每游戏窗口平均，再组合平均 | trends/aggregate.ts heatFor |
| P1 | 时区边界：生命周期用 current_date（库时区），采集用北京时间口径——需确认库时区并统一 | lifecycle/transition.ts |
| P2 | 证据等级细分：description 内部再分官方描述/新闻报道/游戏画面/试玩，实际玩法验证应为更高等级 | analysis/ |
| P2 | playPercentile 装配未实现（BToy playCount 有数据，同平台百分位待做） | scoring/market.ts |

## 第 1 周（2026-12-08 ~ 12-14）

（待记录）

## 第 2 周（2026-12-15 ~ 12-21）

（待记录）
