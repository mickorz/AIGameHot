# Windows 下 child.kill("SIGTERM") 不触发子进程信号处理器（analyze 相关测试超时）

## 问题现象

在本机（Windows）跑 `tests/analyze.test.ts` 时，3 个 SIGTERM 用例（"SIGTERM during the final paid writing call..."、"SIGTERM during successful/failed first score drains slower structure..."）每次都以 60s/120s 测试超时失败，其余 24 个用例通过。同样的失败在 fixture 全部换成 H5 游戏词表之前就存在，与行业 fixture 无关。

## 排查过程

1. 给测试文件临时加日志：stub 能收到全部 5 步模型请求（prefilter/score/score/structure/understand），子进程也发出了 `{ready:true}`——说明分析管线和队列 worker 本身完全正常；
2. 卡点在 `running.child.kill("SIGTERM")` 之后的 `await running.stopping`：子进程从不发送 `{stopping:true}`；
3. 最小实验验证：spawn 一个注册了 `process.on('SIGTERM', ...)` 的子进程，父进程 `child.kill("SIGTERM")`，处理器不执行，子进程直接以 signal=SIGTERM 终止。

## 根因

Node.js 在 Windows 上没有 POSIX 信号机制：`child.kill('SIGTERM')`（以及 SIGINT/SIGKILL）会调用 TerminateProcess **无条件终止目标进程**，目标进程里注册的 SIGTERM 处理器永远不会运行。而这 3 个测试的全部被测行为——"优雅关闭时让在途付费请求先落库、任务回到可重试状态"——恰恰只能通过信号处理器进入（`shutdownSignal.abort()` 之后才有的那条路径）。测试依赖 POSIX 信号语义，Windows 上该路径不可达。

## 解决方案

无需也无法在 fixture 层面解决（这不是产品代码 bug：优雅关闭逻辑本身在 POSIX 上工作正常，最小复刻脚本验证了整条管线）。处理方式：

- 在 Linux/macOS（CI、Linux 部署机）上这些用例照常通过；
- 在 Windows 开发机上这 3 个用例会持续失败，属于预期内的平台限制。若要让本机全绿，可在用例上按平台跳过（如 `test(..., { skip: process.platform === "win32" }, ...)`），由维护者决定是否合入（属测试行为变更，超出本批次"只改 fixture"的授权）。

对比：`tests/analyze-kill.test.ts` 用的是 `SIGKILL`，它在 Windows 上同样是"无条件终止"，但这正是该测试想模拟的硬杀语义，因此在 Windows 上也能通过。

## 预防/注意事项

- 凡是依赖"向子进程发信号并期待处理器执行"的测试（SIGTERM 优雅关闭、SIGHUP 重载等），在 Windows 上都不可测；写这类测试时优先考虑平台无关的触发方式（如进程内直接调用 shutdownSignal.abort()），或在 POSIX 上才运行。
- 判断"测试失败是不是 fixture 问题"的最快办法：临时在 stub 里打日志确认模型请求是否到达、子进程 message 是否收到，把卡点定位到具体 await。
