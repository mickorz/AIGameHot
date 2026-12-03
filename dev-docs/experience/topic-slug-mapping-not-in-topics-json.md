# 主题 slug 映射表与 topics.json 不一致（换行业改测试的坑）

## 问题现象

换行业（AIHOT → AIGameHot，H5 游戏生态）修 tests/ 时，按映射表把旧主题 slug 换成新 slug（如 `minimax→gamepix`、`kimi→newgrounds`、`cursor→poki`），测试仍失败：`loadTopicPage("gamepix")` 返回 null，报 `Cannot read properties of null (reading 'topic')`。

## 排查过程

对照 `industry/topics.json` 与 `packages/backend/src/publication/topics.ts`：`loadTopicPage` 在 `findTopic(slug)` 为空时返回 null。逐条核对映射表里的目标 slug 是否真的存在于当前 `topics.json`。

## 根因

映射表的「主题 slug」一列是按旧→新语义就近给的方向，**不保证目标 slug 在新 topics.json 里存在**。换行业后的 topics.json company 组只登记了 6 个公司主题：`poki`、`crazygames`、`itch-io`、`godot`、`unity`、`gdevelop`；映射表里的 `gamepix`（原 minimax）、`newgrounds`（原 kimi）没有对应主题页，`voodoo`、`construct`、`yandex-games`、`gamemonetize` 同样只在 `industry/taxonomy.ts` 的 ENTITIES 里有实体，没有主题页。

## 解决方案

改 fixture 前先核对 `industry/topics.json` 的主题清单，映射目标必须取「实际存在的主题 slug」：

- `minimax→gamepix` 实际用 `poki`（topic-cache-deadline、topics-withdrawal 的主报告主体）；
- `qwen→gdevelop` 成立（gdevelop 主题存在）；
- `kimi→newgrounds` 实际用 `itch-io`（withdrawal 测试需要第三个未使用的公司主题）；
- `cursor→poki` 里的 `cursor` 在「空主题」断言处改用 `gdevelop`（该文件中保证无内容的主题）。

注意同文件内断言间的依赖：某测试需要「无内容的主题」（断言 indexable=false、items=[]、第 2 页不存在）时，其他测试不能再往这个主题写报告，选主题前要通读整个文件的 fixture 占用情况。

## 预防/注意事项

- 凡是涉及 `loadTopicPage` / `findTopic` / 主题 slug 断言的测试，映射目标是 topics.json 的键，不是 taxonomy.ts 的 ENTITIES id；两者名字相近（`itch-io` 实体 id 与主题 slug 相同，但 `newgrounds` 只有实体没有主题）。
- 改完后跑 `loadTopicPage(<新slug>)` 的测试路径即可在第一轮就暴露这类问题（返回 null → `page!.topic` 抛 TypeError）。
