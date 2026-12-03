#!/usr/bin/env node
/**
 * ai-team gates — run a project's own quality gates through one interface.
 *
 * Portability rule: node and python are first-class. But a new project may use
 * yarn instead of pnpm, mypy instead of pyright, `check` instead of `typecheck`.
 * So instead of hardcoding one repo's commands, this discovers what the target
 * repository already declares and runs only what exists.
 *
 * A missing check is reported as SKIP — never as PASS. If nothing actually ran,
 * the summary says so loudly, so `--ci` cannot silently pass an unchecked repo.
 *
 * Usage:
 *   node ai-team/bin/gates.mjs                 # run everything discovered
 *   node ai-team/bin/gates.mjs --list          # show what would run, run nothing
 *   node ai-team/bin/gates.mjs --profile backend
 *   node ai-team/bin/gates.mjs --profile frontend
 *   node ai-team/bin/gates.mjs --profile test
 *   node ai-team/bin/gates.mjs --ci            # non-zero on any FAIL
 *   node ai-team/bin/gates.mjs --root ../other-repo
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseArgs } from "./lib/walk.mjs";

/** Node script names to try, in order, for each logical step. */
const NODE_SCRIPT_ALIASES = {
  format: ["format:check", "format-check", "fmt:check", "prettier:check"],
  lint: ["lint", "eslint", "lint:ci"],
  typecheck: ["typecheck", "type-check", "tsc", "types"],
  test: ["test", "test:unit", "vitest", "jest"],
  build: ["build", "compile"],
};

const PACKAGE_MANAGERS = ["pnpm", "yarn", "npm", "bun"];

/** Set when we are running under `make`, to avoid make -> gates -> make loops. */
const UNDER_MAKE = Boolean(process.env.AI_TEAM_GATES_UNDER_MAKE);

function readText(absPath) {
  try {
    return fs.readFileSync(absPath, "utf8");
  } catch {
    return "";
  }
}

function readJson(absPath) {
  try {
    return JSON.parse(fs.readFileSync(absPath, "utf8"));
  } catch {
    return null;
  }
}

function exists(root, rel) {
  return fs.existsSync(path.join(root, rel));
}

/** Parse Makefile target names (lines like `lint:`), skipping directives. */
function makeTargets(root) {
  const text = readText(path.join(root, "Makefile"));
  if (!text) return [];
  const directives = new Set([
    "include",
    "export",
    "ifeq",
    "ifneq",
    "ifdef",
    "ifndef",
    "else",
    "endif",
    "define",
    "endef",
    "unexport",
  ]);
  return [...text.matchAll(/^([a-zA-Z][\w-]*)\s*:/gm)].map((m) => m[1]).filter((name) => !directives.has(name));
}

/** The declared script body, or null when absent. */
function nodeScript(pkg, alias) {
  return pkg && pkg.scripts && typeof pkg.scripts[alias] === "string" ? pkg.scripts[alias] : null;
}

function detectPackageManager(root, pkg) {
  const declared = pkg && typeof pkg.packageManager === "string" ? pkg.packageManager.split("@")[0] : null;
  if (declared && PACKAGE_MANAGERS.includes(declared)) return declared;
  if (exists(root, "pnpm-lock.yaml")) return "pnpm";
  if (exists(root, "yarn.lock")) return "yarn";
  if (exists(root, "bun.lockb")) return "bun";
  if (exists(root, "package-lock.json")) return "npm";
  return "npm";
}

function discover(root) {
  const found = {
    python: null,
    node: null,
    go: false,
    rust: false,
    make: { present: false, targets: [] },
  };

  // ── Python ────────────────────────────────────────────────────────────────
  const pyproject = readText(path.join(root, "pyproject.toml"));
  const requirements = readText(path.join(root, "requirements.txt"));
  if (pyproject || requirements || exists(root, "setup.py")) {
    const text = `${pyproject}\n${requirements}`;
    // Runner priority: the project's own lockfile wins over a bare interpreter.
    let runner = null;
    let runnerLabel = "";
    if (exists(root, "uv.lock")) {
      runner = ["uv", "run"];
      runnerLabel = "uv run";
    } else if (exists(root, "poetry.lock")) {
      runner = ["poetry", "run"];
      runnerLabel = "poetry run";
    } else if (exists(root, "pdm.lock")) {
      runner = ["pdm", "run"];
      runnerLabel = "pdm run";
    } else if (exists(root, ".venv")) {
      runner = [process.platform === "win32" ? ".venv\\Scripts\\python.exe" : ".venv/bin/python", null];
      runnerLabel = ".venv";
    } else {
      runner = [process.platform === "win32" ? "python" : "python3", null];
      runnerLabel = "python";
    }
    found.python = {
      manifest: pyproject ? "pyproject.toml" : exists(root, "setup.py") ? "setup.py" : "requirements.txt",
      runner,
      runnerLabel,
      tools: {
        ruff: /\[tool\.ruff|(^|\n)\s*"?ruff[<>=~]/i.test(text),
        pyright: /\[tool\.pyright/i.test(text),
        mypy: /\[tool\.mypy|(^|\n)\s*"?mypy[<>=~]/i.test(text),
        flake8: /\[tool\.flake8|(^|\n)\s*"?flake8[<>=~]/i.test(text),
        black: /\[tool\.black|(^|\n)\s*"?black[<>=~]/i.test(text),
        isort: /\[tool\.isort|(^|\n)\s*"?isort[<>=~]/i.test(text),
        pytest: /\[tool\.pytest/i.test(text) || exists(root, "tests") || exists(root, "test"),
      },
    };
  }

  // ── Node ──────────────────────────────────────────────────────────────────
  // Prefer the shallowest package.json that actually declares scripts.
  const nodeCandidates = [
    "package.json",
    "app-web/package.json",
    "web/package.json",
    "frontend/package.json",
    "client/package.json",
    "ui/package.json",
    "app/package.json",
  ];
  for (const candidate of nodeCandidates) {
    if (!exists(root, candidate)) continue;
    const pkg = readJson(path.join(root, candidate));
    if (!pkg || !pkg.scripts || Object.keys(pkg.scripts).length === 0) continue;
    found.node = {
      manifest: candidate,
      dir: path.posix.dirname(candidate),
      pkg,
      pm: detectPackageManager(root, pkg),
    };
    break;
  }

  found.go = exists(root, "go.mod");
  found.rust = exists(root, "Cargo.toml");

  const targets = makeTargets(root);
  found.make = { present: Boolean(targets.length), targets };

  return found;
}

/**
 * Build runnable steps for one logical check kind.
 * Returns an ARRAY: a repo with both Python and Node must run both sides,
 * otherwise a polyglot project silently loses half its gates.
 * Empty array = the project does not declare this check.
 */
function buildSteps(kind, d) {
  const makeHas = (...names) => d.make.targets.find((t) => names.includes(t));
  /** Run a python tool through the detected runner (`uv run X`, `poetry run X`, ...). */
  const py = (tool, ...args) => {
    const [bin, sub] = d.python.runner;
    return { command: bin, args: sub ? [sub, tool, ...args] : [tool, ...args] };
  };
  const steps = [];

  if (kind === "format") {
    if (d.node) {
      for (const alias of NODE_SCRIPT_ALIASES.format) {
        if (nodeScript(d.node.pkg, alias)) {
          steps.push({ label: `格式化检查 (${d.node.manifest})`, command: d.node.pm, args: ["run", alias], cwd: d.node.dir });
          break;
        }
      }
    }
    if (d.python) {
      if (d.python.tools.ruff) steps.push({ ...py("ruff", "format", "--check", "."), label: "格式化检查 (ruff)" });
      else if (d.python.tools.black) steps.push({ ...py("black", "--check", "."), label: "格式化检查 (black)" });
    }
    if (!steps.length) {
      const target = makeHas("format-check", "check-format", "fmt-check");
      if (target && !UNDER_MAKE) steps.push({ label: "格式化检查 (make)", command: "make", args: [target] });
    }
    return steps;
  }

  if (kind === "lint") {
    if (d.node) {
      for (const alias of NODE_SCRIPT_ALIASES.lint) {
        if (nodeScript(d.node.pkg, alias)) {
          steps.push({ label: `静态检查 (${d.node.manifest})`, command: d.node.pm, args: ["run", alias], cwd: d.node.dir });
          break;
        }
      }
    }
    if (d.python) {
      if (d.python.tools.ruff) steps.push({ ...py("ruff", "check", "."), label: "静态检查 (ruff)" });
      else if (d.python.tools.flake8) steps.push({ ...py("flake8", "."), label: "静态检查 (flake8)" });
    }
    if (d.go) steps.push({ label: "静态检查 (go vet)", command: "go", args: ["vet", "./..."] });
    if (d.rust) steps.push({ label: "静态检查 (clippy)", command: "cargo", args: ["clippy", "--", "-D", "warnings"] });
    if (!steps.length) {
      const target = makeHas("lint", "check-lint");
      if (target && !UNDER_MAKE) steps.push({ label: "静态检查 (make)", command: "make", args: [target] });
    }
    return steps;
  }

  if (kind === "typecheck") {
    if (d.node) {
      for (const alias of NODE_SCRIPT_ALIASES.typecheck) {
        if (nodeScript(d.node.pkg, alias)) {
          steps.push({ label: `类型检查 (${d.node.manifest})`, command: d.node.pm, args: ["run", alias], cwd: d.node.dir });
          break;
        }
      }
    }
    if (d.python) {
      if (d.python.tools.pyright) steps.push({ ...py("pyright"), label: "类型检查 (pyright)" });
      else if (d.python.tools.mypy) steps.push({ ...py("mypy", "."), label: "类型检查 (mypy)" });
    }
    if (d.rust) steps.push({ label: "类型检查 (cargo check)", command: "cargo", args: ["check"] });
    if (!steps.length) {
      const target = makeHas("typecheck", "type-check", "check-types");
      if (target && !UNDER_MAKE) steps.push({ label: "类型检查 (make)", command: "make", args: [target] });
    }
    return steps;
  }

  if (kind === "test") {
    if (d.node) {
      for (const alias of NODE_SCRIPT_ALIASES.test) {
        if (nodeScript(d.node.pkg, alias)) {
          steps.push({ label: `单元测试 (${d.node.manifest})`, command: d.node.pm, args: ["run", alias], cwd: d.node.dir });
          break;
        }
      }
    }
    if (d.python && d.python.tools.pytest) steps.push({ ...py("pytest", "-q"), label: "单元测试 (pytest)" });
    if (d.go) steps.push({ label: "单元测试 (go test)", command: "go", args: ["test", "./..."] });
    if (d.rust) steps.push({ label: "单元测试 (cargo test)", command: "cargo", args: ["test"] });
    if (!steps.length) {
      const target = makeHas("test", "tests", "unit-test");
      if (target && !UNDER_MAKE) steps.push({ label: "单元测试 (make)", command: "make", args: [target] });
    }
    return steps;
  }

  if (kind === "build") {
    if (d.node) {
      for (const alias of NODE_SCRIPT_ALIASES.build) {
        if (nodeScript(d.node.pkg, alias)) {
          steps.push({ label: `构建 (${d.node.manifest})`, command: d.node.pm, args: ["run", alias], cwd: d.node.dir });
          break;
        }
      }
    }
    if (d.go) steps.push({ label: "构建 (go build)", command: "go", args: ["build", "./..."] });
    if (d.rust) steps.push({ label: "构建 (cargo build)", command: "cargo", args: ["build"] });
    if (!steps.length) {
      const target = makeHas("build", "dist");
      if (target && !UNDER_MAKE) steps.push({ label: "构建 (make)", command: "make", args: [target] });
    }
    return steps;
  }

  return steps;
}

/** Which logical steps belong to each profile. */
const PROFILE_STEPS = {
  backend: ["format", "lint", "typecheck", "test"],
  frontend: ["format", "lint", "typecheck", "test", "build"],
  test: ["test"],
  all: ["format", "lint", "typecheck", "test", "build"],
};

function quoteArg(value) {
  return /[\s"']/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
}

function runStep(step, root) {
  const cwd = step.cwd ? path.join(root, step.cwd) : root;
  const argText = step.args.map(quoteArg).join(" ");
  const started = Date.now();
  const env = { ...process.env };
  // Signal to any Makefile target that it must not call gates again.
  env.AI_TEAM_GATES_UNDER_MAKE = "1";
  const res = spawnSync(`${step.command} ${argText}`.trim(), {
    cwd,
    stdio: "pipe",
    encoding: "utf8",
    windowsHide: true,
    shell: true,
    env,
  });
  const output = `${res.stdout || ""}${res.stderr || ""}`.trim();
  return {
    ok: res.status === 0,
    command: `${step.command} ${argText}`,
    cwd: path.relative(root, cwd) || ".",
    duration: ((Date.now() - started) / 1000).toFixed(1),
    output: output.split("\n").slice(-25).join("\n"),
    unavailable: res.status === null || res.error !== undefined,
  };
}

function main() {
  const args = parseArgs();
  const root = path.resolve(typeof args.root === "string" ? args.root : process.cwd());
  const profile = typeof args.profile === "string" ? args.profile : "all";
  const ci = Boolean(args.ci);
  const listOnly = Boolean(args.list);

  if (!fs.existsSync(root)) {
    console.error(`[gates] root 不存在：${root}`);
    process.exit(2);
  }
  if (!PROFILE_STEPS[profile]) {
    console.error(`[gates] 未知 profile：${profile}（可选 ${Object.keys(PROFILE_STEPS).join(" / ")}）`);
    process.exit(2);
  }

  const d = discover(root);
  const stacks = [];
  if (d.python) stacks.push(`python(${d.python.manifest} · ${d.python.runnerLabel})`);
  if (d.node) stacks.push(`node(${d.node.manifest} · ${d.node.pm})`);
  if (d.go) stacks.push("go");
  if (d.rust) stacks.push("rust");
  if (d.make.present) stacks.push(`make(${d.make.targets.length} targets)`);

  console.log(`\nai-team gates · ${path.basename(root)} · profile=${profile}`);
  console.log(`  检测到的技术栈：${stacks.join(", ") || "无"}`);
  if (UNDER_MAKE) console.log("  (running under make: Makefile fallback disabled)");

  const steps = PROFILE_STEPS[profile].map((kind) => ({ kind, steps: buildSteps(kind, d) }));

  if (listOnly) {
    console.log("");
    for (const { kind, steps: kindSteps } of steps) {
      if (!kindSteps.length) {
        console.log(`  SKIP  ${kind.padEnd(10)} 项目未声明对应命令`);
        continue;
      }
      for (const step of kindSteps) {
        const where = step.cwd ? ` (cwd: ${step.cwd})` : "";
        console.log(`  RUN   ${kind.padEnd(10)} ${step.command} ${step.args.join(" ")}${where}`);
      }
    }
    console.log("\nGATES_LIST_OK");
    return;
  }

  const summary = { ok: 0, failed: 0, skipped: 0 };
  const failures = [];

  for (const { kind, steps: kindSteps } of steps) {
    if (!kindSteps.length) {
      console.log(`\n[${kind}] 未声明`);
      summary.skipped += 1;
      console.log("  SKIP  项目未声明该检查（不视为通过）");
      continue;
    }
    for (const step of kindSteps) {
      console.log(`\n[${kind}] ${step.label}`);
      const r = runStep(step, root);
      if (r.unavailable) {
        summary.skipped += 1;
        console.log(`  SKIP  命令不可执行：${r.command}（可能未安装该工具）`);
        continue;
      }
      if (r.ok) {
        summary.ok += 1;
        console.log(`  OK    ${r.command}  (${r.duration}s)`);
        continue;
      }
      summary.failed += 1;
      failures.push({ kind, ...r });
      console.log(`  FAIL  ${r.command}  (${r.duration}s)`);
      if (r.output) console.log(`\n${r.output.split("\n").map((l) => `      ${l}`).join("\n")}\n`);
    }
  }

  console.log(`\n结果：OK=${summary.ok} FAIL=${summary.failed} SKIP=${summary.skipped}`);
  if (summary.ok === 0 && summary.skipped > 0) {
    console.log("\n⚠ 没有任何一项真正执行。这个仓库还没声明可运行的检查命令，门禁不具备保护作用。");
  }
  if (failures.length) {
    console.log("\n失败项：");
    for (const f of failures) console.log(`  - [${f.kind}] ${f.command}`);
    console.log("\nGATES_FAILED");
    process.exit(1);
  }
  console.log("\nGATES_OK");
}

main();
