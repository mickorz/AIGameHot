/**
 * 分层守卫（架构强制）：packages/* 与 apps/* 的 import 方向必须只向下。
 *
 * 层划分（数值越小越基础；上层可 import 下层，禁止反向）：
 *   L1 基础设施   （纯工具/契约，不依赖上层任何东西）
 *   L2 内核        （领域逻辑，可依赖 L1）
 *   L3 适配        （外部系统封装：宿主 SDK、数据库、HTTP 客户端）
 *   L4 服务/表面   （用例编排、工具面；同层可互相引用）
 *   L5 应用装配   （apps/*：入口，只装配不实现业务）
 *
 * 同层之间允许互相引用（同层协作不是违规）。
 *
 * 依赖：node:test + tsx（或等价 TS 执行器）。若项目用 vitest/jest，
 * 把 test()/assert 换成对应框架，逻辑不动。
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

const ROOT = path.resolve(import.meta.dirname, "../..")

// TODO: 按项目实际 packages/* 目录填写（新包必须登记——第二个用例会拦住漏登）
const LAYERS: Record<string, number> = {
  contracts: 1,
  backend: 4,
  // 示例：utils: 1, contracts: 1, core: 2, adapters: 3, services: 4, api: 5
}

/** apps/* 统一按 L5 处理 */
const APPS_LAYER = 5

function unitOf(relPath: string): string | null {
  const parts = relPath.split("/")
  if (parts[0] === "packages") return parts[1] ?? null
  if (parts[0] === "apps") return "apps"
  return null
}

function rankOf(unit: string): number {
  if (unit === "apps") return APPS_LAYER
  const layer = LAYERS[unit]
  assert.notEqual(layer, undefined, `分层表缺少 ${unit}，请在 LAYERS 中登记`)
  return layer as number
}

function collectTs(dir: string, out: string[] = []): string[] {
  const abs = path.join(ROOT, dir)
  if (!fs.existsSync(abs)) return out
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue
      collectTs(rel, out)
    } else if (rel.endsWith(".ts") || rel.endsWith(".tsx")) out.push(rel)
  }
  return out
}

// 覆盖三种写法：from "..."、副作用 import "..."、动态 import("...")
const SPEC = /(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g

test("分层守卫：packages/apps 的跨单元 import 只能指向同层或更低层", (t) => {
  const files = [...collectTs("packages"), ...collectTs("apps")]
  if (files.length === 0) {
    t.skip("packages/ 与 apps/ 还没有源码")
    return
  }

  const violations: string[] = []
  for (const file of files) {
    const fromUnit = unitOf(file)
    if (!fromUnit) continue
    const fromRank = rankOf(fromUnit)
    const src = fs.readFileSync(path.join(ROOT, file), "utf8")
    for (const match of src.matchAll(SPEC)) {
      const spec = match[1]
      if (!spec || !spec.startsWith(".")) continue
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec))
      const toUnit = unitOf(target)
      if (!toUnit || toUnit === fromUnit) continue
      const toRank = rankOf(toUnit)
      if (toRank > fromRank) {
        violations.push(`${file} -> ${toUnit}(L${toRank})：L${fromRank} 禁止 import 上层 ${spec}`)
      }
    }
  }
  assert.deepEqual(violations, [], `发现 ${violations.length} 处分层违规:\n${violations.join("\n")}`)
})

test("分层守卫：每个 packages/* 目录都在分层表中登记", () => {
  const dir = path.join(ROOT, "packages")
  if (!fs.existsSync(dir)) return
  const dirs = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
  const missing = dirs.filter((d) => LAYERS[d] === undefined)
  assert.deepEqual(missing, [], `新增包未登记层级: ${missing.join(", ")}（在本文件 LAYERS 补一行）`)
})
