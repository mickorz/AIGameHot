# platform-rankings 模块设计（F2 榜单追踪）

> 来源：2026-12-03 需求评审（外部评审意见 + 代码核实）。定位：独立业务模块，复用框架基础设施，不复用文章采集数据模型。
> 状态：设计定稿待实施。P0 PoC 已完成（见 §6）。

## 1. 架构决策

- **独立模块** `modules/platform-rankings/`：框架模块机制已具备（模块可声明独立迁移/队列/Cron/HTTP/前台页/后台页/MCP/告警；`site/modules/server.ts` 当前空清单，首批实战）。
- **复用基础设施**：`guardedFetch`（SSRF/代理/超时/限额）、`jinaRead`（JS 渲染 + 付费回执）、pg-boss、`job_runs`、预算熔断。不重造采集底座。
- **不复用文章采集模型**：Candidate 面向文章（URL 判重/AI 评分/事件归组），榜单是结构化状态快照，语义不同。**不把榜单动态伪装成文章塞进 articles**。
- 早期迁移 0003 的 `lb_*` 表是旧 AI 评测排行榜（0053 已删）；`events/hot.ts` 的 `hot_rankings` 是文章事件热度——两者均不可复用于游戏排名。

## 2. 数据模型（五实体）

| 表 | 内容 |
|---|---|
| `platform_games` | 游戏实体：platform + external_id/slug 稳定识别（不用名称做唯一标识）、名称、URL、封面 |
| `ranking_boards` | 榜单定义：平台、榜单类型、URL、adapter 类型、解析配置、采集频率、启停（后台可配，不硬编码） |
| `ranking_snapshots` | 快照：榜单、采集日期时间、**状态**、游戏数、内容指纹（不可变历史） |
| `ranking_entries` | 排名明细：快照、游戏、排名、游玩数/评分等原始指标 |
| `ranking_changes` | 变化：游戏、前排名/现排名、变化类型（new/up/down/out）、幅度、连续在榜天数、comparison_snapshot_id、**algorithm_version** |

迁移从 0200 起，放 `modules/platform-rankings/migrations/`（migrate.ts 自动扫描模块迁移）。

## 3. 快照状态机（关键正确性约束）

| 状态 | 含义 | 参与变化计算 |
|---|---|---|
| running | 采集中 | 否 |
| success | 完整成功 | 是 |
| partial | 部分成功 | 否（或仅明确可验证部分） |
| failed | 失败 | 否 |

- **采集失败不得生成空快照**——否则会把昨天全部游戏误判为跌出。
- 首次快照是基线，不标 NEW。
- 连续在榜天数只按连续成功的每日快照计算。

## 4. 变化计算

- 变化类型：`new`（新上榜）/ `up` / `down` / `out`（跌出），带幅度。
- 换血率（固定 Top N）：`(新上榜 + 跌出) / (2N)`；长度不固定的榜单用集合交并比（IoU）。
- `algorithm_version` 随变化记录保存：算法演进时可重算、可解释历史。
- 榜单动态文案（"连续 5 天 Top1"、"从第 30 升至第 5"）由**确定性规则**生成，仅在需要深度解读时调用模型（控成本）。

## 5. 与 F3 精选流的融合：两阶段

- **第一阶段（推荐）**：数据独立，榜单动态存自己的表、独立列表，与 F3 用相同卡片设计语言；首页加榜单动态区块；MCP 可同时查两类。
- **第二阶段（按需）**：框架增加通用 Publication Provider 扩展接口，让模块注册公开内容，统一排序/分页/缓存/权限后再混合进精选流与 RSS/API/MCP。

## 6. P0 PoC 结果（2026-12-04，dev-examples/playgama-rankings-poc/）

- 三个榜单全部成功提取：**Trending now 30 条 / Top Growth 15 条 / New 16 条**，名称零空缺，slug 即 `/game/<slug>` 稳定标识。
- 解析策略（生产 Adapter 原型）：h3 榜单标题（"Trending now" / "Top Growth" / "New"）为锚点 → 向上找含 ≥5 个游戏链接的 section 容器 → 容器内文档流顺序即排名。
- 稳定性：分钟级重复抓取，Top Growth / New 顺序完全一致；Trending 28/30 一致，差异为平台实时波动（前 5 名不变、新游戏实时插入）——印证"每日固定时刻快照"语义。
- 待办：连续三个采集日与人工核对（P0 验收）；section 定位生产化（h3 文本锚点可能变，需 config 化）。

## 7. 平台路线

| 平台 | 方案 | 阶段 |
|---|---|---|
| Playgama | SSR + Cheerio adapter | P0 ✅ PoC / P1 数据引擎 |
| Poki | Jina Browser 渲染 + HTML 解析（扩展 jinaRead 配置） | P2 |
| itch.io | 排序参数 / 接口探测（先不用 Jina） | P2 |
| CrazyGames | Jina Browser PoC，抓不到完整榜单就停 | P3 |
| B站 BToy | 浏览器渲染或放弃 | P4 |

命名注意：Playgama 自家的 "Leaderboards" 指游戏内玩家成绩榜，与本模块语义不同，模块名用 `platform-rankings`。

## 8. 实施阶段（对齐需求文档里程碑）

- **P0** Playgama 采集 PoC（✅ 首轮完成，三连续采集日人工核对进行中）
- **P1** 榜单数据引擎：模块、库表、每日快照、变化计算、失败恢复、任务去重
- **P2** 前台榜单页/游戏历史曲线 + 后台管理（手动采集/失败告警/解析失败原因）
- **P3** 多平台（Poki/itch.io/CrazyGames）+ RSS/API/MCP 出口 + 精选流融合评估

## 9. 补充需求（评审新增）

- 游戏实体唯一性：`platform + external_id/slug`，跨平台同款关联放二阶段
- 采集时段：北京时间固定时刻（如 07:00），各平台可独立配置
- 历史回填：从上线当天开始积累，不把今天的抓取伪装成历史
- 合规：频率限制、失败退避、robots.txt 与平台条款检查、页面结构变化告警；不突破反爬或登录限制
