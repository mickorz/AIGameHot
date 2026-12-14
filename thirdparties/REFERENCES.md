# 第三方参考项目清单（REFERENCES.md）

> 维护规则：所有第三方项目只读，不修改源码；复用代码前必须核对 License；本文件随仓库入库。
> 引入方式分两类：本地只读目录（默认也随仓库入库，重新下载/克隆覆盖更新；需排除的单独在 .gitignore 追加）与 Git Submodule（固定 commit，gitlink 入库）。
> 引入日期：逐条在表格登记时记录。

| ID | 项目 | 仓库 | 本地路径 | 固定 commit | License | 引入日期 | 复用策略 | 研究目的 |
|---|---|---|---|---|---|---|---|---|
| REF-001 | AIHOT | https://github.com/KKKKhazix/AIHOT | thirdparties/AIHOT | 666a67a79da0871f50bb7268e85886c95a25b054 | MIT | 2026-12-02 | 参考架构与方法论，按需复用代码（MIT，保留版权声明） | 本项目的参考基础：借鉴其信源采集、AI 筛选打分、事件聚簇、热度排序与日报生成的整体框架，改造为游戏行业热点平台 |
| REF-002 | ego-lite | https://github.com/citrolabs/ego-lite | thirdparties/ego-lite | 56589ea8b98fd3b17a5d2316bfd8ff7b803d3293 | MIT | 2026-12-02 | 参考架构与方法论，按需复用代码（MIT，保留版权声明） | AI Agent 驱动的 Web 自动化浏览器：为平台采集类模块与浏览器实机自测工作流提供方法论参考 |
| REF-003 | sgames 镜像 | （本地目录，无仓库） | thirdparties/sgames（Windows junction → E:\WorkProjects\webbuild-kb\workspace\sgames） | — | — | 2026-12-08 | 只读参考，不修改任何内容；git 已忽略不入库 | 同类 H5 小游戏站点的抓取样本与 URL 清单（archive-sgames、urls-all.txt），供信源扩充与页面结构对比研究 |

## Submodule 引入与登记流程

1. 引入：`git submodule add <仓库地址> thirdparties/<项目名>`，克隆后固定到目标 commit。
2. 忽略规则：`.gitignore` 默认不忽略 `thirdparties/`，无需白名单；如某个本地只读目录不入库，单独追加该目录的 ignore 条目。
3. 登记：在本文件表格新增一行，固定 commit 用 `git -C thirdparties/<项目名> rev-parse HEAD` 获取；License 读取仓库内 LICENSE 文件，无 LICENSE 的仓库填「未发现 LICENSE 文件」并将复用策略标为「只读研究，禁止复制任何代码」。
4. 一并提交：`.gitmodules`、submodule gitlink、本文件。
5. 本地只读目录：无 gitlink，其余流程相同（登记、提交清单）；不入库的单独追加 ignore 条目。

## 说明

1. Submodule 只作为源码研究与方法论参考，不代表全部集成进最终产品；集成决策记录在 `dev-docs/research/`。
2. 更新方式：本地目录用重新下载/克隆覆盖；Submodule 用 `git submodule update --remote <path>` 固定新 commit 并更新本表。
3. 复用第三方代码前核对其 License 与版权声明；复用思想则把提炼后的内容写进本仓库自己的文档并标注来源。
| REF-004 | xshell-mcp | https://github.com/2head1i/xshell-mcp | thirdparties/xshell-mcp（submodule，固定 709a5f5） | 709a5f59bc18a19feb8fb2237bef664d60717961 | 未声明（README/package.json 均无 License 条目） | 2026-12-11 | 只读参考，不修改、不复制代码（无 License 即默认版权保护） | X shell MCP 服务：研究其 MCP server 结构与 shell 工具封装方式，供本站 MCP 能力设计参考 |
