// ego-browser 渲染通道：JS 渲染平台的榜单提取走用户本机的 ego lite 浏览器。
// ego-browser 命令由 ego lite 桌面应用的 onboarding 注册（Windows 安装在
// %USERPROFILE%/.local/share/ego/active_version_dir/），可用 EGO_BROWSER_PATH 覆盖。
// 提取脚本必须纯 ASCII（ego lite 0.6.4.28 的 Windows 版读 .mjs 文件有解析 bug，
// 用 `nodejs -e` 单行形式）；页面上的中文只会出现在提取结果（stdout JSON）里。
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export function egoBrowserPath(): string {
  if (process.env.EGO_BROWSER_PATH) return process.env.EGO_BROWSER_PATH;
  const platformDir = path.join(homedir(), ".local", "share", "ego", "active_version_dir");
  for (const exe of ["ego-browser.exe", "ego-browser"]) {
    const candidate = path.join(platformDir, exe);
    if (existsSync(candidate)) return candidate;
  }
  return "ego-browser";
}

/** 运行一段 ego-browser nodejs 脚本（-e 形式），返回合并后的输出（脚本 console.log 的 JSON 在其中）。 */
export function runEgoScript(script: string, timeoutMs = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(egoBrowserPath(), ["nodejs", "-e", script], { windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`ego-browser timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", error => { clearTimeout(timer); reject(error); });
    child.on("close", code => {
      clearTimeout(timer);
      // ego-browser 0.6.4.28 (Windows) 把脚本 console.log 写到 stderr；合并两者供提取。
      if (code === 0) resolve(stdout + "\n" + stderr);
      else reject(new Error(`ego-browser exited ${code}: ${(stderr || stdout).slice(0, 300)}`));
    });
  });
}

/** 从 stdout 提取最后一个 JSON 数组（ego-browser 的状态行走 stderr，stdout 就是脚本输出）。 */
export function parseJsonArray(stdout: string): unknown[] {
  const start = stdout.lastIndexOf("[");
  if (start < 0) throw new Error(`ego-browser output has no JSON array: ${stdout.slice(0, 200)}`);
  return JSON.parse(stdout.slice(start)) as unknown[];
}
