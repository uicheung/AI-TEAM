#!/usr/bin/env node
/**
 * ai-team bootstrap — one command to start stage 1 on any repository.
 *
 * Runs: scan → init → prints the exact next actions.
 * Safe to re-run: init never overwrites existing docs unless --force.
 *
 * Usage:
 *   node ai-team/bin/bootstrap.mjs
 *   node ai-team/bin/bootstrap.mjs --root ../other-repo
 *   node ai-team/bin/bootstrap.mjs --force            # regenerate skeletons
 */
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/walk.mjs";

const BIN_DIR = path.dirname(fileURLToPath(import.meta.url));

function run(script, scriptPath, args, label) {
  console.log(`\n▶ ${label}`);
  const res = spawnSync(process.execPath, [scriptPath || path.join(BIN_DIR, script), ...args], {
    stdio: "inherit",
    windowsHide: true,
  });
  return res.status ?? 1;
}

function main() {
  const args = parseArgs();
  const root = path.resolve(typeof args.root === "string" ? args.root : process.cwd());
  const forward = ["--root", root];
  if (args.force) forward.push("--force");

  // The kit lives wherever this script is, which may differ from --root
  // (installed kits are copied, so scripts must resolve relative to themselves).
  const scanCode = run("scan.mjs", null, forward, "采集事实 (scan)");
  if (scanCode !== 0) {
    console.error("\n[bootstrap] scan 失败，终止。");
    process.exit(scanCode);
  }

  const initCode = run("init.mjs", null, forward, "生成知识库骨架 (init)");
  if (initCode !== 0) {
    console.error("\n[bootstrap] init 失败，终止。");
    process.exit(initCode);
  }

  console.log(`
═══════════════════════════════════════════════════════════
  阶段 1 已就绪。接下来分两件事：
═══════════════════════════════════════════════════════════

【A. AI 做】把下面这段作为一个任务交给你的 Agent（或直接用 /repo-wiki）：

   按 ai-team/skills/repo-wiki/SKILL.md 执行阶段 1：
   1. 读 .ai-team/facts.json，这是唯一可信的事实来源
   2. 逐个填写 docs/ai 里所有 <!-- AI-FILL --> 分析槽
   3. 每条结论必须给出 file:line 证据；无法确认的写进「待确认」
   4. 每填完一个文件就跑 node ai-team/bin/verify.mjs
   5. 直到 VERIFY_OK 再交给我审核

【B. 人做】AI 交付后的人工审核（不可跳过）：

   □ 模块职责：module-index.md 每个目录的职责是否真的理解
   □ 调用关系：business-flows/ 的调用链是真实调用，不是命名推断
   □ API 契约：请求/响应字段与 schema 一致
   □ 数据关系：外键与业务含义正确
   → 审核结论写进 docs/ai/coverage.md 的「验收记录」

【C. 门禁】

   node ai-team/bin/verify.mjs         # 必须 VERIFY_OK
   node ai-team/bin/verify.mjs --strict # 连「待确认」也不允许（最终态）
`);
  console.log("BOOTSTRAP_OK");
}

main();
