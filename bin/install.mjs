#!/usr/bin/env node
/**
 * ai-team install — copy the kit into another repository.
 *
 * The kit is the single source of truth. Installing copies it (and optionally
 * registers skills/agents into the destination's agent-client folders) so a
 * team can adopt it in one command.
 *
 * Usage:
 *   node ai-team/bin/install.mjs --target ../other-repo
 *   node ai-team/bin/install.mjs --target . --register copilot
 *   node ai-team/bin/install.mjs --target . --register codex
 *   node ai-team/bin/install.mjs --target . --register both --force
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureDir, parseArgs } from "./lib/walk.mjs";

const KIT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const REGISTRATION_TARGETS = {
  copilot: { skills: ".github/skills", agents: ".github/agents" },
  codex: { skills: ".agents/skills", agents: ".agents/agents" },
  claude: { skills: ".claude/skills", agents: ".claude/agents" },
  // Editors that mirror the same `skills/` layout but have no agent concept.
  cursor: { skills: ".cursor/skills", agents: null },
  codebuddy: { skills: ".codebuddy/skills", agents: null },
  qoder: { skills: ".qoder/skills", agents: null },
};

function copyDir(srcDir, destDir, { force }) {
  const copied = [];
  const skipped = [];
  ensureDir(destDir);
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      const nested = copyDir(src, dest, { force });
      copied.push(...nested.copied);
      skipped.push(...nested.skipped);
      continue;
    }
    if (fs.existsSync(dest) && !force) {
      skipped.push(path.relative(destDir, dest));
      continue;
    }
    fs.copyFileSync(src, dest);
    copied.push(entry.name);
  }
  return { copied, skipped };
}

/** Copy skill directories so `SKILL.md` name stays in sync with the dir name. */
function registerSkills(srcSkillsDir, destSkillsDir, { force }) {
  const result = { copied: [], skipped: [] };
  if (!fs.existsSync(srcSkillsDir)) return result;
  for (const entry of fs.readdirSync(srcSkillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const out = copyDir(path.join(srcSkillsDir, entry.name), path.join(destSkillsDir, entry.name), { force });
    if (out.copied.length) result.copied.push(entry.name);
    else result.skipped.push(entry.name);
  }
  return result;
}

function main() {
  const args = parseArgs();
  const target = path.resolve(typeof args.target === "string" ? args.target : process.cwd());
  const force = Boolean(args.force);
  const register = typeof args.register === "string" ? args.register : null;

  if (!fs.existsSync(target)) {
    console.error(`[install] target 不存在: ${target}`);
    process.exit(2);
  }
  if (target === path.dirname(KIT_DIR)) {
    console.log("[install] target 就是套件所在仓库，跳过复制（只做注册）");
  } else {
    const dest = path.join(target, "ai-team");
    const out = copyDir(KIT_DIR, dest, { force });
    console.log(`\n[install] 套件已复制到 ${dest}`);
    console.log(`  新增 ${out.copied.length} 个文件`);
    if (out.skipped.length) console.log(`  跳过 ${out.skipped.length} 个已存在文件（用 --force 覆盖）`);
  }

  if (register) {
    const aliases = { all: ["copilot", "codex", "claude", "cursor", "codebuddy", "qoder"] };
    const targets = aliases[register] ?? (register === "both" ? ["copilot", "codex"] : [register]);
    for (const name of targets) {
      const spec = REGISTRATION_TARGETS[name];
      if (!spec) {
        console.error(
          `[install] 未知 --register 值: ${name}（可选 ${Object.keys(REGISTRATION_TARGETS).join(" / ")} / both / all）`,
        );
        process.exit(2);
      }
      const skillOut = registerSkills(path.join(KIT_DIR, "skills"), path.join(target, spec.skills), { force });
      console.log(`\n[register:${name}] skills → ${spec.skills}  新增 ${skillOut.copied.length}，跳过 ${skillOut.skipped.length}`);

      if (!spec.agents) continue;
      const agentOut = copyDir(path.join(KIT_DIR, "agents"), path.join(target, spec.agents), { force });
      console.log(`[register:${name}] agents → ${spec.agents}  新增 ${agentOut.copied.length}，跳过 ${agentOut.skipped.length}`);
    }
  }

  console.log(`
下一步：
  1. cd ${target}
  2. node ai-team/bin/bootstrap.mjs
  3. 让 Agent 执行 ai-team/skills/repo-wiki/SKILL.md
  4. node ai-team/bin/verify.mjs  直到 VERIFY_OK
`);
  console.log("INSTALL_OK");
}

main();
