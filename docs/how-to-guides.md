# How-To Guides

## Add a Game Industry Source

场景：让平台开始从新的游戏行业信源（媒体、厂商公告、社区）收集资料。

1. 启动服务（见 [getting-started.md](getting-started.md)）。
2. 进入后台管理界面，打开「信源管理」。
3. 新增信源：填写名称、类型（RSS / 页面 / API）、抓取地址、抓取频率。
4. 保存后手动触发一次该信源的采集，确认能拉到条目。
5. 等待一轮精选打分，前台热点列表出现来自该信源的内容。

预期结果：新信源进入定时采集循环，其内容经筛选后出现在热点与日报中。

## Update the AIHOT Reference Submodule

场景：参考项目 AIHOT 上游有更新，需要同步到本地参考。

1. `git submodule update --remote thirdparties/AIHOT`
2. `git -C thirdparties/AIHOT rev-parse HEAD` 获取新 commit。
3. 更新 `thirdparties/REFERENCES.md` 中 REF-001 的「固定 commit」。
4. 一并提交：submodule gitlink 与 `thirdparties/REFERENCES.md`。

预期结果：本地参考代码与上游一致，清单登记同步更新。

## Add a New Capability Package

场景：新增一个能力模块（packages/ 下的一包）。

1. `mkdir -p packages/<kebab-name>/src`。
2. 在包内实现单一职责的能力，不向上 import。
3. 更新 `tests/contract/layer-guard.test.ts` 的 `LAYERS` 表登记该包层级。
4. 在需要的 app（L5）中装配使用。

预期结果：分层守卫测试通过，新包只能被允许的方向引用。
