# Tailwind v4 @source 白名单漏掉模块页面文件，响应式类全部失效

## 问题现象

`/library` 页面的左侧分类栏在桌面浏览器（1536px 视口）不显示，页面顶部出现本应只在手机端显示的横滚分类行。`hidden md:block`、`md:hidden` 这对断点类像完全不存在一样。

排查中还发现历史页面同样受影响：游戏雷达方向卡的 `md:grid-cols-2 xl:grid-cols-3`、游戏库大全的 `sm:grid-cols-3 lg:grid-cols-5` 从未生效（一直单列/两列兜底）。

## 排查过程

1. 检查页面 HTML：`<aside class="hidden w-44 shrink-0 md:block">` 存在，但 `offsetWidth = 0`。
2. 检查构建产物 CSS：`grep 'md\:block' apps/web/build/client/assets/root-*.css` 返回 0 处——**类根本没被编译进 CSS**。
3. 检查 `apps/web/app/app.css`：Tailwind v4 用 `@source` 显式声明扫描范围：

   ```css
   @source "../../../modules/*/{web.tsx,web/**}";
   ```

   只有模块的 `web.tsx`（侧栏/Agent 面板）和 `web/` 子目录被扫描。页面文件（`rankings.tsx`、`games.tsx`、`library.tsx`、`watchlist.tsx`）不在范围内，其中的类全部不会生成。

## 根因

Tailwind v4 不自动扫描源码（本项目用 `@source` 白名单模式，注释明确写了"modules' other files are not scanned"以避免后端代码里的词被当成类名）。新增模块页面文件时，没人记得把它加进 `@source`——页面能渲染（React 照常输出 class 字符串），但对应 CSS 规则不存在，样式静默失效。

## 解决方案

在 `apps/web/app/app.css` 为每个模块页面文件显式加一行 `@source`：

```css
@source "../../../modules/game-watch/watchlist.tsx";
@source "../../../modules/platform-rankings/rankings.tsx";
@source "../../../modules/platform-rankings/games.tsx";
@source "../../../modules/platform-rankings/library.tsx";
```

### 尝试过但不生效的写法（v4 的 glob 限制）

- `{web.tsx,*.tsx,web/**}` —— 单星 `*.tsx` 不匹配
- `{web.tsx,**/*.tsx,web/**}` —— 双星也不匹配（brace 组合里疑似只支持显式文件名和 `dir/**`）

验证方式：build 后 `grep -c 'md\\:block' apps/web/build/client/assets/root-*.css`，>0 才算修复。

## 预防/注意事项

- **新增模块页面（`modules/<mod>/<page>.tsx`）时，必须在 `apps/web/app/app.css` 加对应的 `@source` 行**，否则该页面的所有 Tailwind 类（不只响应式类，任何新类名）都不会进 CSS。
- 症状有迷惑性：布局代码看起来正确、SSR HTML 正确、老类名（如 `grid`、`flex` 这类页面文件与 web.tsx 共用的）也正常，只有新类静默失效。
- 快速自检：改完页面样式后 grep 构建产物 CSS 确认新类已生成，或直接用浏览器 DevTools 看该类的 CSSOM 规则是否存在。
