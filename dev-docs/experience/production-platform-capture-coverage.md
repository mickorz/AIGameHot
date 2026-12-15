# 生产部署后游戏平台采集覆盖缩水（9 平台仅 2 平台成功）

日期：2026-12-15
环境：腾讯云 101.33.255.175（CentOS 7，国内出口），AIGameHot Docker 五容器

## 问题现象

本地开发环境 9 个游戏平台适配器全部工作（约 450 款游戏/次），部署到腾讯云生产后手动触发 `rankings.capture`，仅 2 个平台入库：playgama(56) + bilibili_btoy(50)，其余 7 个平台零数据。job 状态仍是 ok（适配器逐平台隔离失败，不中断整体）。

## 排查过程与根因

从容器/服务器实测各平台连通性，结合 `modules/platform-rankings/adapters/*.ts` 首行注释标注的抓取方式：

| 平台 | 抓取方式 | 服务器连通性 | 根因 |
| --- | --- | --- | --- |
| playgama | HTTP SSR | ✅ | 成功 |
| bilibili_btoy | B站公开 API | ✅ | 成功（国内站） |
| itch.io | HTTP guardedFetch | ❌ 000（连接超时） | **国内出口连不上** |
| gamestats.appbrain.com | HTTP guardedFetch | ❌ 000 | **国内出口连不上** |
| poki | ego-browser 渲染 | 302 可达 | 适配器依赖**本机 ego lite**（`EGO_BROWSER_PATH`），生产容器没有 |
| crazygames | ego-browser 渲染 | 200 可达 | 同上 |
| coolmath | ego-browser（CF 403 直抓必挂） | 403 | 同上 |
| gamepix | ego-browser（CF 403 直抓必挂） | 403 | 同上 |
| studioziver | HTTP SSR | 200 但页面异常 | **站点按出口 IP 返回日语版首页**（`lang="ja"`，81KB，0 个 `/games/day-` 链接），适配器报 `no game links found`；本地出口拿到的是 35KB 含 31 链接的版本 |

## 经验与注意事项

1. **本地全绿 ≠ 生产可用**。抓取类功能的覆盖面取决于生产服务器的出口网络与地理位置，部署后必须逐平台实测（`curl -m 8` 逐域名 + 看 `platform_games` 按 platform 分组的行数）。
2. **ego-browser 系适配器不可上无桌面服务器**：ego lite 是本机桌面工具，容器里没有。选择把这类平台带上生产 = 需要服务器 headless 浏览器方案（Playwright 等），属架构改动，先评估再动手。
3. **地区自适应站点要固定语言路径**：对按 IP 返回不同语言版本的站点（如 studioziver.com 的 ja 版），适配器应显式请求固定 locale 路径或 cookie，并在解析失败时把拿到的页面特征（长度/语言标记）写进错误信息，便于此类排查。
4. 排障时的快速命令：
   ```bash
   # 哪些平台没抓到
   docker exec aihot-db-1 psql -U aihot -d aihot -c "select platform, count(*) from platform_games group by platform;"
   # job 状态（适配器失败不会让 job 变 failed）
   docker exec aihot-db-1 psql -U aihot -d aihot -tAc "select id, job, status from job_runs order by id desc limit 5;"
   # 容器内复现单适配器
   docker exec aihot-api-1 node -e 'import("/app/modules/platform-rankings/adapters/<x>.ts").then(m=>m.captureX().then(b=>console.log(b)))'
   ```

## 处置决定（2026-12-15）

- 生产先以 playgama + bilibili_btoy 运行，明天 07:00 cron 自动更新。
- itch/gamestats 等配出口代理后再启用；4 个 ego-browser 平台需服务器浏览器渲染方案，暂缓。
- studioziver 待改适配器固定英文版路径后重测。
