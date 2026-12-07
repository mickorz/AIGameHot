# Game Watch 技术设计（Batch 0 + Batch 1）

> 产品定义来源：用户提供的《Game Watch：游戏开发者机会雷达》产品方案（四维关注指数、双渠道发现、生命周期状态机、五 Batch 路线）。
> 本文档覆盖前两个 Batch 的正式技术设计：**跨平台游戏实体、新闻事实关联、候选发现契约**——评审建议的三项核心。
> 日期：2026-12-07。状态：待评审 → 实施。

## 0. 定位

Game Watch 把两个独立数据系统连接成"游戏为中心"的关注档案：`platform-rankings`（表现信号）+ 新闻事件系统（行业信号）。**榜单和新闻负责发现，信号中心负责判断，Game Watch 负责持续跟踪。** 评分与生命周期（Batch 2-4）不在本文档范围。

## 1. 已核实的基础设施（设计依据）

| 设施 | 现状 | Game Watch 用法 |
|---|---|---|
| `facts` | 表存在：`subject / action / object / occurred_at / story_id / manual`，结构抽取产物（如「W4 Games 捐赠商业主机移植技术 → Godot基金会」） | 新闻发现的输入：**以 facts 为中心，不对原始文章做游戏实体提取** |
| `fact_articles` | `fact_id + article_id + role` | 证据追溯：游戏新闻证据 → fact → 报道原文 |
| `story_signals` | `story_id + article_id + participant_key + source_id + kind`；`participant_key` 已实现同源去重（`source:` / `owner:` / `group:` / 社区账号前缀，见 `events/hot.ts:118`） | **独立来源计数的直接复用**：同一事件的十篇转载在 participant 维度已是同一个 |
| `stories` / `story_heat_hourly` | 事件聚类与热度时序 | 行业信号的价值输入（Batch 2） |
| `platform_games` | 模块迁移 0200 起，`platform + external_id` 稳定识别，271 款 | 榜单发现的输入；**不改 platform-rankings 数据模型** |
| `ranking_snapshots` | 状态机（success 才参与计算），每日 07:00 | 榜单发现只读 `status='success'` 快照（沿用正确性约束） |
| `ranking_changes` | `new/up/down/out + streak_days + algorithm_version` | 增长信号直接来源（new = 新上榜、up = 上升、streak = 持续性） |
| 模块机制 | `defineServerModule`：schedules / queues / http / agent / llms | `modules/game-watch/` 与 platform-rankings 同构 |
| 模型调用 | `paidRequest` 回执 + 预算熔断，幂等 logicalKey | AI 提取/画像走同一网关，幂等键含 `evidence_fingerprint` |

迁移编号：platform-rankings 占用 0200-0206，game-watch 从 **0210** 起（留 0207-0209 给榜单模块增量）。

## 2. Batch 0：游戏实体层

### 2.1 数据模型（七张核心表）

```mermaid
flowchart TD
    A[game_entities 统一游戏实体] --> B[game_entity_platforms 平台映射]
    A --> C[game_entity_aliases 名称别名]
    A --> D[game_watch_items 关注状态]
    E[facts 新闻事实] --> F[game_watch_news_links 新闻证据]
    A --> F
    B --> G[platform_games 平台游戏]
    A --> H[game_watch_assessments AI画像]
    A --> I[game_watch_scores 评分快照]
```

| 表 | 关键字段 | 职责 | 迁移 |
|---|---|---|---|
| `game_entities` | `id, canonical_name, developer, genres jsonb, first_seen_at, status` | 跨平台统一身份 | 0210 |
| `game_entity_platforms` | `game_id, platform_game_id, confidence, match_method, confirmed_by` | 实体↔平台游戏映射 | 0211 |
| `game_entity_aliases` | `game_id, alias, language, source` | 名称与别名 | 0212 |
| `game_watch_news_links` | `game_id, fact_id, story_id, event_type, confidence, verified` | 新闻证据关联 | 0213 |
| `game_watch_items` | `game_id, status, manual_override jsonb, discovered_via, created_at` | 关注状态（V1 先只有 candidate/watching，完整状态机 Batch 4） | 0214 |
| `game_watch_scores` | `game_id, computed_at, market_score, news_score, coverage, algorithm_version` | 评分快照（Batch 2 落地，表先建） | 0215 |
| `game_watch_assessments` | `game_id, evidence_fingerprint, profile jsonb, research_score, model, prompt_version` | AI 画像（Batch 3 落地，表先建） | 0216 |

设计约束：
- **`platform_games` 不动**：平台内识别（platform + external_id）已是稳定层；实体层在其上做跨平台统一，失败不影响榜单。
- **新闻侧零侵入**：不修改 `facts` / `stories` / 文章表；关联全部落在 `game_watch_news_links`，可整体删除重建。
- 评分/画像表先建不先写：Batch 0 冻结数据形状，避免后续迁移拆改。

### 2.2 实体解析：置信度与匹配优先级

**置信度三档（写入 `game_entity_platforms.confidence` 与 `game_watch_news_links.confidence`）：**

| 档位 | 值 | 来源 | 参与证据计算 |
|---|---|---|---|
| confirmed | 1.0 | 平台 ID 精确匹配（同 platform + external_id）；人工确认 | 是 |
| auto | 0.8 | 已确认别名精确匹配（不区分大小写/空白） | 是 |
| candidate | 0.3-0.6 | 开发商+名称组合、AI 语义匹配 | **否——进入待确认，不产生证据**（防止"AI 因为名称相似就合并两个游戏"） |

**匹配优先级（resolve 顺序，先命中先停）：**
1. 平台官方 URL / platform + external_id（唯一确定性来源）
2. 已确认别名（`game_entity_aliases` 精确匹配，含中英文）
3. canonical_name + developer 组合（同开发商下同名才合并）
4. AI 语义匹配（仅产生 candidate 级，等人工）

**人工消歧工作流（V1 简化为 SQL/API 操作，后台界面 Batch 4）：**
- 待确认队列 = `confidence < 0.8` 的 platforms/news_links 行
- 人工操作：确认合并（升 confirmed）、拒绝（标记 rejected，不再参与匹配）、手工创建别名
- 人工值永远不被自动任务覆盖：resolve 跳过已有人工标记的行

### 2.3 实体种子（冷启动）

Batch 0 不做全量 AI 匹配。种子来源（全部 deterministic）：
1. **同名跨平台映射**：`platform_games` 中各平台 name 完全一致（如 "Subway Surfers" 出现在多个平台）→ auto 级候选，供人工确认
2. **别名注入**：从 `industry/taxonomy.ts` 的已知游戏（如 SUBWAY_SURFERS 类）与新闻高频游戏名注入 aliases——本阶段先用数据驱动，词表驱动放 Batch 1 之后

## 3. Batch 1：双渠道候选发现契约

### 3.1 榜单发现（`game-watch.discover-ranking`，每日 07:30，榜单快照后半小时）

**输入契约：**
- 只读 `ranking_snapshots.status='success'`（沿用状态机约束——失败快照不产生错误信号）
- 读当日 `ranking_changes`：`new`（新上榜）与 `up`（上升）为发现事件
- 读 `ranking_entries` + `platform_games` 取游戏身份

**输出契约（进 `game_watch_items` + 实体层）：**
```
发现信号 = { platform_game_id, board_key, signal: "new" | "up" | "streak", strength, date }
```
- 新游戏的 platform_game 无映射实体 → 创建 game_entity（canonical_name = 平台名，confirmed=1.0——同平台内天然确定）→ `discovered_via='ranking'`
- 已有实体 → 只记录信号（Batch 2 的市场表现原料）
- **新游戏不被淘汰**：无 7 天历史时进 `candidate` 状态展示为「新发现」，不参与评分排名（coverage 不足）

**幂等与重跑安全**：同 (game_entity, date, board, signal) 唯一——重复发现跳过；快照重采不重复计数。

### 3.2 新闻发现（`game-watch.discover-news`，每 30 分钟，增量）

**输入契约：**
- 只读**已归组进 story 的公开 facts**（`facts.story_id IS NOT NULL`，且报道可见性沿用 hot.ts 的 `evidenceCondition()` 语义）
- 增量：`facts.created_at > 上次扫描水位`（水位存模块自己的 settings 或表内 max）

**提取流程（两阶段，都走 paidRequest 幂等）：**

```mermaid
flowchart TD
    A[扫描新 facts] --> B[游戏相关性预筛]
    B --> |相关| C[AI 提取游戏实体与事件类型]
    B --> |无关| D[标记跳过 不再处理]
    C --> E[实体匹配 resolve]
    E --> |唯一匹配| F[写 game watch news links]
    E --> |创建新实体| G[候选实体 待确认]
    E --> |多义| H[待人工消歧]
    F --> I[触发信号重算标记]
```

**预筛（便宜模型，复用回执）**：fact 的 subject/action/object/title 是否指向具体游戏（排除纯公司经营/引擎版本类）。幂等键：`fact_id`。

**AI 提取输出契约（structured JSON）：**
```
{
  "eventType": "game_launch | breakout_case | gameplay_innovation | platform_distribution | monetization | publisher_activity | studio_activity | technology",
  "game": { "name": string, "aliases": string[], "developer": string | null, "platforms": string[] },
  "claims": [{ "type": string, "value": string, "evidence": string /* 原文句子 */ }]
}
```
- **事实/推断/未知三分**（提取提示词强制）：claims 只能来自原文句子（带 evidence 引用）；推断单独放 `interpretation`；无证据不允许生成高可信度结论
- `verified` 字段**不由模型自定**：由确定性规则初判（evidence 是否 fact 的 subject/object/action 原文、是否官方信源 fact_article.role），存 `game_watch_news_links.verified`
- 幂等键：`game_watch_news_links` 的 (fact_id, game_id) 唯一 + 提取回执 logicalKey 含 fact_id

**独立来源计数（复用现成机制）**：新闻证据的"来源数"按 `story_signals.participant_key` distinct 计数——引擎已把同源转载折叠，无需新写去重逻辑。

### 3.3 候选合并规则

- 两渠道发现的同一实体 = 同一条 `game_watch_items`（`discovered_via` 记录 'ranking' / 'news' / 'both'）
- 合并发生在实体层：任一渠道命中已有 entity 即关联，不复制候选
- 候选池状态：`candidate`（任一渠道单信号）→ `watching`（两类有效信号 或 一个强新闻事件）——完整状态机 Batch 4

### 3.4 队列与调度（复用 pg-boss 模块机制）

| 任务 | 频率 | 说明 |
|---|---|---|
| `game-watch.discover-ranking` | cron 每日 07:30 | 读当日成功快照与变化 |
| `game-watch.discover-news` | cron 每 30 分钟 | 增量扫 facts（水位） |
| `game-watch.resolve-entity` | ModuleQueue 按需 | AI 提取后的实体匹配（与采集解耦，可重试） |

调度注册走 `defineServerModule.schedules` + `queues`（与 rankings.capture 同构）。

## 4. 关键场景测试矩阵（Batch 0/1 验收）

| 场景 | 预期 | 验证层 |
|---|---|---|
| 同款游戏两个平台出现 | 同一 game_entity，两条 platforms 映射 | 单元：resolver |
| 两款同名不同游戏 | 不合并（无 developer 佐证时进 candidate，不产生证据） | 单元：resolver |
| 同一新闻 10 家转载 | 独立来源数 = participant_key distinct（1 个或多个独立参与方） | 集成：news link 计数 |
| 榜单采集失败 | 无 success 快照 → 无发现信号、无跌出误判 | 集成：discover-ranking 跳过 |
| fact 无游戏相关 | 预筛跳过并记水位，不重复付费 | 集成：幂等 |
| 新游戏无历史 | 进 candidate「新发现」，不因缺数据被评 0 分 | 单元：合并规则 |
| AI 提取无证据句子 | claims 拒收（evidence 必须命中原文） | 单元：契约校验 |
| 重复跑发现任务 | 幂等跳过（唯一约束） | 集成 |
| 人工确认映射 | 自动 resolve 不覆盖人工行 | 单元：resolver 跳过逻辑 |

## 5. 实施顺序（Batch 0 → 1）

1. **Batch 0**（工程骨架）：`modules/game-watch/` 包 + 迁移 0210-0216 + `entities.ts`（种子与 resolver 骨架）+ 注册三清单 → 验收：同名跨平台游戏合并为一个实体
2. **Batch 1a**（榜单发现）：discover-ranking 任务 + 候选入库 → 验收：当日新上榜游戏自动成为候选实体
3. **Batch 1b**（新闻发现）：预筛 + 提取提示词（放模块内 `prompts/`，独立于 industry 的新闻评分——**不复用 selection-score.md**）+ news_links 写入 + 待确认队列 → 验收：一条游戏相关 fact 产出带证据的关联
4. 人工消歧最小操作面：管理 API（确认/拒绝/别名）——页面 Batch 4

## 6. 明确不做（本 Batch）

- 评分计算与覆盖度（Batch 2：本批只留表结构与信号标记）
- AI 游戏画像与可借鉴性（Batch 3）
- 生命周期完整状态机与前台页（Batch 4）
- Steam / Google Play 等新数据源（发现适配器架构就绪后再加）
- 修改 platform-rankings 或新闻系统任何表
