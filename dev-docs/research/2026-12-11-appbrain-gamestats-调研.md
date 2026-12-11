# AppBrain Game Stats 调研——数据获取与接入分析

> 调研日期：2026-12-11。站点：https://gamestats.appbrain.com/
> 结论先行：**值得接入，但不是当作数据源抄数据，而是当作三样东西用**：① 行业聚合信源（进日报素材流）② 门户扩充清单与采集方法参考 ③ 趋势/匹配算法参考。不建议高频抓取或直接搬运他们的聚合结果。

## 1. 站点是什么

AppBrain Game Stats（AppTornado GmbH，做 Android 市场统计的 AppBrain 的姊妹产品）——**专门追踪网页游戏（web game）门户的公开统计站**，每天抓取约 15 个 H5 游戏门户的公开游戏列表：标题、开发者、发布日期、评分、votes、plays、comments，以及每个门户首页精选了哪些游戏。Sitemap 显示已索引约 **40,000+ 款游戏**（games-1.xml 单片就有 4 万 URL）。

**与我们的重叠**：我们已采集 4/15 门户（Playgama、Poki、CrazyGames、itch.io）。他们还覆盖：Y8、GamePix、Game Jolt、Coolmath Games、Astrocade、Spawn、Wavedash、mindblown 等——全是 H5 门户，与我们的行业完全同域。

## 2. 他们独有的数据维度（我们没有的）

| 维度 | 内容 | 对我们的价值 |
| --- | --- | --- |
| **跨门户游戏匹配** | 同一游戏在多门户的列表聚合成一个游戏页（匹配策略：app store 链接 → 标题+开发者 → 独特标题；宁拆勿合） | 我们 game_entities 有实体概念但门户间数据未聚合，Moto X3M 在 4 个门户的数据是散的 |
| **门户首页精选跟踪** | "Featured on homepages right now"——门户编辑推荐位 | 平台方意图的风向标，比玩家榜单更有行业信号 |
| **增速趋势算法** | Taking off = 近 3 天增速 vs 前一周，仅在门户最活跃 1/4 游戏内计算并平滑，防小样本跳顶 | 比我们 Game Watch 的动能算法精细，可参考改进 |
| **数据时序** | 每游戏 votes/plays 的每日增量（+662/day、59 天累计） | 评分/热度的时间序列 |
| **开发者排名** | 开发者分数 = 旗下游戏在各门户 popularity 之和；同名不同写法合并 | 我们没有开发者维度 |
| **Bluesky 演示 feed** | 公共 feed + 搜索门户游戏链接，每日刷新赞/转两周，过滤 NSFW | 新渠道：独立开发者在 Bluesky 发 demo 是早期信号 |
| **New releases** | 按发布日期的新游列表 | 我们有 NEW 徽章但按"首次上榜"，没有真实发布日期 |

## 3. 数据获取方式分析

| 途径 | 可行性 | 说明 |
| --- | --- | --- |
| **公开 API** | ❌ | robots.txt `Disallow: /api/` 说明有内部 API 但明确不让爬（实测 404，需要鉴权） |
| **SSR 页面抓取** | ✅ 可行 | Astro 静态生成，无反爬挑战（未检测到 Cloudflare challenge），数据全在 HTML 里；需走代理（我们网络直连不通） |
| **sitemap 全量枚举** | ✅ 可行 | sitemap.xml 按日更新，pages/developers/games-N 分片，4 万游戏 URL 可枚举 |
| **图片** | ❌ 不要 | `/img/` 被 robots 禁止（他们的图片代理），用游戏自家封面即可 |
| 法律/伦理边界 | ⚠️ | 数据本身是门户公开信息的再聚合；抓取应低频（每日一次）、注明来源、不搬运他们的图片与文案。AppBrain 是商业公司，高频抓取或冒充其数据都有风险 |

## 4. 接入方式选项

### 方案 A：把 gamestats 当信源接入日报流（推荐先做）
抓三个列表页（`/`、`/trending`、new releases）的每日快照 → 存为 articles → 走我们已有的 AI 筛选/归组 → 成为**行业日报素材**（"本周网页游戏圈：门户精选、上升趋势、新发布"）。注明来源（AppBrain Game Stats）。
- 成本：一个 adapter + 信源配置，约 1 天
- 价值：日报多一个专业维度，无需改数据模型
- 风险：低频抓取 + 注明来源，合规压力小

### 方案 B：参考他们的门户清单，扩充自有原始采集（中期）
他们验证过 Y8、GamePix、Game Jolt、Coolmath 等门户的采集方法。我们逐个接（像接 Playgama 那样写 adapter），成为**一手数据**进 platform-rankings。
- 成本：每门户 0.5~1 天（Y8/GamePix 有公开列表页，Game Jolt 有 API）
- 价值：数据自主、可长期跟踪、我们的 tag/NEW/HOT 体系直接复用
- 建议：优先 GamePix（与我们已有门户互补度高）与 Coolmath Games（教育向大流量门户）

### 方案 C：跨门户匹配 + 算法参考（长期）
用他们的匹配策略把我们的 platform_games 按 game_entities 聚合；增速算法（3 天 vs 前周、活跃 1/4 平滑）改进 Game Watch 动能。
- 成本：匹配策略 1~2 天；算法改进 1 天 + 回测
- 价值：数据质量跃升，Game Watch 推荐更准

### 不推荐
- 高频/全量抓 gamestats 的 4 万游戏页——二手数据、法律风险、维护对抗成本高
- 去逆向他们的内部 `/api/`——robots 明确禁止，越界

## 5. 建议路线

1. **P1（本周可做）**：方案 A——gamestats 三个列表页接入信源采集，进日报流
2. **P2（验证期后）**：方案 B 先接 GamePix + Coolmath Games 两个门户
3. **P3（Game Watch 二期）**：方案 C 匹配与算法

## 关联

- thirdparties/REFERENCES.md（若引入其页面样本做参考需登记）
- dev-docs/todos/2026-12-08-游戏大厅后续升级需求.md（需求 1 真实标签已落地，本调研是其延续）
- 相关文件：modules/platform-rankings/adapters/（门户 adapter 模式）、packages/backend/src/sources/（信源采集管道）
