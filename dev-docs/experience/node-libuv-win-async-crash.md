# Node 子进程 mock.module + process.exit 在 Windows 上崩溃

## 问题现象

tests/outbound-headers.standalone.test.ts、tests/outbound-protocol.standalone.test.ts 的用例（子进程用 `--experimental-test-module-mocks` + `mock.module()` 后 `process.exit(0)`）在 Windows 上 `Command failed` 退出码 3221226505（0xC0000409）。子进程逻辑本身完全正确（stdout 的 JSON 结果与断言期望一致）。

## 根因

libuv Windows 实现的断言崩溃：`Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), file src\win\async.c, line 94`。`mock.module()` 注册的模块 mock handle 在 `process.exit()` 时仍处关闭流程，libuv 的 async handle 断言失败强制崩溃。Linux 上无此断言，进程正常退出，所以上游 CI 全绿。

## 解决方案

该行为平台性不可测（崩溃发生在测试逻辑全部完成之后的退出阶段），测试加 `{ skip: process.platform === "win32" }`。同仓库已有两类同类处理：SIGTERM 优雅关闭测试（Windows kill 语义）、backup 真实 pg_dump 测试（无 pg_dump 二进制时 skip）。

## 预防/注意事项

- Windows 本机跑 AIHOT 测试套件遇到 `Command failed` 且无 stderr 详情的子进程测试，先用 TAP reporter（`--test-reporter=tap`）看完整 error，确认是否 `win\async.c` 断言或退出码 0xC0000409。
- 手写新测试时避免「mock.module 后立即 process.exit」的组合在 Windows 上验证退出码。
