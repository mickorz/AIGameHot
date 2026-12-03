---
name: browser-selftest
version: 2.0.0
display_name: 浏览器实机自测
display_name_en: Browser Self-Testing
description: >
  Use ego-browser (ego lite) to do end-to-end self-testing of this project during
  development: start the dev server, open pages in the browser, snapshot and click
  UI, run assertions, archive screenshots. Use when a change touches UI or pages
  and needs real-browser verification, or when first installing ego lite on a machine.
description_zh: >-
  用 ego-browser（ego lite 浏览器）对本项目做端到端实机自测：起 dev 服务、打开页面、
  快照并点击 UI、断言、截图存档。适用场景：改动触及 UI 或页面需要真实浏览器验证时；
  或首次在本机安装 ego lite。
description_en: >
  Use ego-browser (ego lite browser) to do end-to-end self-testing of this project:
  start the dev server, open pages, snapshot and click UI, run assertions, archive
  screenshots. Use when a change touches UI or pages and needs real-browser
  verification, or when first installing ego lite on a machine.
---

# 浏览器实机自测（browser-selftest）

用 **ego-browser**（ego lite，本项目 `thirdparties/ego-lite` 的参考浏览器）对 web 项目做端到端实机自测：
起服务 → 打开页面 → 快照 → 交互 → 断言 → 截图存档 → 收尾。

## 边界

- 只做端到端实机验证（真实浏览器行为）；单元/回归断言由项目测试命令负责，互不替代
- **实机收尾是硬性要求**：typecheck / 单测过 ≠ 渲染对（编译合法不代表渲染逻辑对）。
  触及 UI 的改动必须本技能实测收尾
- CLI 优先：能用 curl / API 验证的（健康检查、造删测试数据）不驱动浏览器

## 一、前置：ego-browser 可用

任何浏览器任务前先运行：

```bash
ego-browser skill
```

它打印与已装版本匹配的用法指南（命令集、断言方法、收尾命令），以它的输出为准；
输出以 `[ego-browser:skill] end of guide` 结尾，缺失则被截断，重定向到文件分段读。

- `ego-browser` 命令不存在 → ego lite 未安装：按
  `.claude/skills/ego-browser/references/install-windows.md` 引导用户从
  https://lite.ego.app/ 下载安装器并完成首次 onboarding（onboarding 会把
  `ego-browser` 注册进 PATH，之后需要新终端）。
- `skill` 是未知命令 → 版本过旧：`ego-browser upgrade`。
- `ego-browser skill` 每次升级后重跑一次。

## 二、自测工作流（日常）

### 1. 起被测服务并探活

```bash
# 开发服务走 portless 稳定域名（首次运行 portless 会创建本地 CA 并请求管理员授权信任）
node --env-file=.env apps/api/src/main.ts > dev-examples/api-dev.log 2>&1 &     # API（内部 8301）
node --env-file=.env apps/worker/src/main.ts > dev-examples/worker-dev.log 2>&1 & # 采集/精选任务
PORTLESS_QUIET=1 portless web.aigamehot --app-port 8300 node --env-file=.env apps/web/server.ts > dev-examples/web-portless.log 2>&1 &
sleep 6
curl -sk -o /dev/null -m 10 -w "%{http_code}\n" https://web.aigamehot.localhost/   # 探活，期望 200
```

注意：**watch 服务重启后浏览器仍持旧 HTML**——截图与断言前先刷新页面。

### 2. 造/删测试数据（CLI 优先）

能用 API / 脚本造数据的走 API，不驱动浏览器填表。
curl 传含中文的 JSON body 必须用文件（`--data-binary @file`）。
测完用 DELETE / 清理脚本回收数据。

### 3. 打开页面（先确认 URL）

被测入口是 `https://web.aigamehot.localhost`（portless 域名；不再用 localhost:端口 直连）。
按 `ego-browser skill` 输出的打开/导航命令访问目标页面，打开后先确认落在目标页
（应用可能恢复上次会话），被劫持则按指南用不触发整页刷新的方式改回目标路由。

### 4. 快照与交互（核心循环）

按 `ego-browser skill` 的指南做：快照拿元素引用 → 点击/填表（带观察）→ 读变化。
- 引用从最新快照复制，不要猜编号；页面替换后引用重置
- 等内容用条件等待，不要 sleep；等待超时 ≠ 失败——先快照看页面实际状态

### 5. 断言（按优先级）

1. 交互自带的观察结果（点击/填表后的变化文本）
2. 读元素文本 / 元素计数 / 结构化抽取（表格、列表）
3. 页面全局求值（computed style、返回 JSON）——最后手段
4. 截图文件大小：纯空白页几百字节，有内容通常 >10KB

断言要点：分支/接线类改动必须同时测「目标命中」与「回归无泄漏」。

### 6. 截图存档（存 dev-examples）

按指南用位置参数存图，路径约定：

```bash
dev-examples/<主题>-shots/01-场景.png
```

存 `dev-examples/`（沙盒目录，随仓库入库，运行产物除外），文件名带序号与场景。
**截图前先刷新**——服务重启后浏览器仍持旧 HTML。
模型不能直接看截图时，用 `zai_mcp_server_analyze_image` 传路径 + 具体视觉断言提问
（「九宫格中心是否填充」，不要泛泛「看看对不对」）。

### 7. 结束收尾

按指南收尾（关闭本次开的页面/tab），清理测试数据，按需停服务
（netstat 找 PID + `taskkill //F //PID <pid>`；严禁 `taskkill //F //IM node.exe` 全杀）。

## 三、常见坑

| 症状 | 处理 |
|---|---|
| `ego-browser` 命令不存在 | 未安装/未 onboarding：见第一节前置，引导用户安装 |
| `skill` 未知命令 | `ego-browser upgrade`，之后重跑 `ego-browser skill` |
| localhost:端口 直连随机 302 | portless 接管端口属正常机制：一律用 `https://web.aigamehot.localhost` |
| 证书警告 | `portless trust` 重装本地 CA；浏览器重启后再试 |
| wait 超时 | 先快照看实际状态；`get url` 确认没被劫持到别的页 |
| 页面行为是旧代码 | 服务没重启 / 浏览器持旧 HTML：重启服务；截图前先刷新 |
| 中文 API body 报错 | curl `--data-binary @file` |

## 四、验证完成标准

实机自测完成 = 服务探活 ok + 目标页面可达且命中（断言通过）+ 回归断言无泄漏 +
截图存档 + 收尾 + 测试数据清理。
