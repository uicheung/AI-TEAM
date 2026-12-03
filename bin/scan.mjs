#!/usr/bin/env node
/**
 * ai-team scan — deterministic repository inventory.
 *
 * Purpose: hand the AI a *facts* file it cannot invent. Everything here comes
 * from real files on disk. Anything derived from naming conventions is tagged
 * `heuristic: true` so downstream docs can mark it "needs confirmation".
 *
 * Usage:
 *   node ai-team/bin/scan.mjs
 *   node ai-team/bin/scan.mjs --root ../other-repo --out .ai-team/facts.json
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { countLines, isReadableText, parseArgs, readText, toPosix, walk, writeJson } from "./lib/walk.mjs";

const KIT_VERSION = "1.0.0";

const LANGUAGE_BY_EXT = {
  ".py": "Python",
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".go": "Go",
  ".java": "Java",
  ".kt": "Kotlin",
  ".cs": "C#",
  ".rb": "Ruby",
  ".php": "PHP",
  ".rs": "Rust",
  ".swift": "Swift",
  ".dart": "Dart",
  ".scala": "Scala",
  ".vue": "Vue",
  ".svelte": "Svelte",
  ".sql": "SQL",
  ".sh": "Shell",
  ".ps1": "PowerShell",
  ".md": "Markdown",
  ".yml": "YAML",
  ".yaml": "YAML",
  ".toml": "TOML",
  ".json": "JSON",
};

const SOURCE_EXTS = new Set([
  ".py",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".go",
  ".java",
  ".kt",
  ".cs",
  ".rb",
  ".php",
  ".rs",
  ".swift",
  ".dart",
  ".scala",
  ".vue",
  ".svelte",
  ".sql",
  ".prisma",
]);

const MANIFESTS = [
  "package.json",
  "pyproject.toml",
  "requirements.txt",
  "setup.py",
  "go.mod",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "Cargo.toml",
  "composer.json",
  "Gemfile",
  "pubspec.yaml",
];

const ENTRYPOINT_CANDIDATES = [
  "app/main.py",
  "main.py",
  "src/main.py",
  "manage.py",
  "asgi.py",
  "wsgi.py",
  "src/main.ts",
  "src/main.tsx",
  "src/index.ts",
  "src/index.tsx",
  "src/App.tsx",
  "index.js",
  "server.js",
  "src/server.ts",
  "cmd/server/main.go",
  "main.go",
  "Program.cs",
  "src/Program.cs",
  "config.ru",
  "index.php",
];

const ROUTE_PATTERNS = [
  {
    framework: "fastapi-flask",
    re: /^\s*@\s*[\w.]*(?:app|router|api_router|bp|blueprint)\s*\.\s*(get|post|put|patch|delete|route|websocket)\s*\(\s*["'`]([^"'`]+)["'`]/gim,
  },
  {
    framework: "express-koa-fastify",
    re: /^\s*(?:app|router|server|fastify)\s*\.\s*(get|post|put|patch|delete|all)\s*\(\s*["'`]([^"'`]+)["'`]/gim,
  },
  {
    framework: "nestjs",
    re: /^\s*@(Get|Post|Put|Patch|Delete)\(\s*(?:["'`]([^"'`]*)["'`])?/gim,
  },
  {
    framework: "spring",
    re: /^\s*@(Get|Post|Put|Patch|Delete|Request)Mapping\(\s*(?:value\s*=\s*)?["']([^"']+)["']/gim,
  },
  {
    framework: "go-http",
    // No `i` flag and no `router` alias: Go uses uppercase verbs, and matching
    // case-insensitively would duplicate Express's `router.get(...)`.
    re: /^\s*(?:r|mux|g|api|group)\s*\.\s*(GET|POST|PUT|PATCH|DELETE|HandleFunc|Handle)\s*\(\s*["']([^"']+)["']/gm,
  },
];

/**
 * Model detection is split into two buckets because "model" means different
 * things in the codebase: persistence tables vs request/response schemas.
 * Downstream docs must never mix them.
 */
const TABLE_MODEL_PATTERNS = [
  {
    kind: "sqlmodel-table",
    // SQLModel: class X(BaseModel, table=True) / class X(SQLModel, table=True)
    re: /^\s*class\s+(\w+)\s*\(\s*([^\n]*?,)?\s*table\s*=\s*True[^\n]*\)/gim,
  },
  { kind: "sqlalchemy-declarative", re: /^\s*class\s+(\w+)\s*\(\s*(?:Base|DeclarativeBase)\s*\)/gim },
  { kind: "django-orm", re: /^\s*class\s+(\w+)\s*\(\s*models\.Model\s*\)/gim },
  { kind: "prisma", re: /^\s*model\s+(\w+)\s*\{/gim },
  { kind: "jpa-hibernate", re: /@Entity[\s\S]{0,400}?class\s+(\w+)\s*\{/gim },
  { kind: "typeorm", re: /@Entity[\s\S]{0,400}?export\s+class\s+(\w+)/gim },
];

const SCHEMA_MODEL_PATTERNS = [
  {
    kind: "pydantic-sqlmodel-schema",
    re: /^\s*class\s+(\w+)\s*\(\s*(?:BaseModel|SQLModel)\s*\)/gim,
  },
  { kind: "ts-interface", re: /^\s*(?:export\s+)?interface\s+(\w+)\s*\{/gim },
  { kind: "ts-type", re: /^\s*(?:export\s+)?type\s+(\w+)\s*=\s*\{/gim },
  { kind: "ts-zod", re: /^\s*(?:export\s+)?const\s+(\w+)\s*=\s*z\.(?:object|enum|union)\(/gim },
  { kind: "dataclass", re: /^\s*@dataclass[^\n]*\n(?:[^\n]*\n){0,3}?\s*class\s+(\w+)/gim },
  { kind: "go-struct", re: /^\s*type\s+(\w+)\s+struct\s*\{/gim },
];

const CI_LOCATIONS = [
  { path: ".github/workflows", kind: "github-workflow", dir: true },
  { path: ".gitlab-ci.yml", kind: "gitlab-ci", dir: false },
  { path: "Jenkinsfile", kind: "jenkins", dir: false },
  { path: "azure-pipelines.yml", kind: "azure", dir: false },
  { path: ".circleci/config.yml", kind: "circleci", dir: false },
  { path: "bitbucket-pipelines.yml", kind: "bitbucket", dir: false },
];

const TEST_FRAMEWORK_HINTS = [
  ["pytest", /import\s+pytest|from\s+pytest/],
  ["unittest", /unittest\./],
  ["vitest", /from\s+["']vitest["']|"vitest"/],
  ["jest", /from\s+["']@jest|"\s*jest\s*"|jest\.config/],
  ["playwright", /@playwright\/test/],
  ["cypress", /cypress/],
  ["go-test", /\*testing\.T\b|\bt\.Run\b/],
  ["junit", /org\.junit/],
  ["xunit", /xunit|MSTest|NUnit/],
  ["rspec", /RSpec|rspec/],
];

function git(root, args) {
  const res = spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  if (res.status !== 0) return null;
  const out = (res.stdout || "").trim();
  return out.length ? out : null;
}

function readJson(absPath) {
  try {
    return JSON.parse(fs.readFileSync(absPath, "utf8"));
  } catch {
    return null;
  }
}

function detectPythonKinds(text) {
  const pairs = [
    ["FastAPI", /fastapi/i],
    ["LangGraph", /langgraph/i],
    ["LangChain", /langchain/i],
    ["SQLModel", /sqlmodel/i],
    ["SQLAlchemy", /sqlalchemy/i],
    ["Alembic", /alembic/i],
    ["Django", /django/i],
    ["Flask", /flask/i],
    ["Celery", /celery/i],
    ["Pydantic", /pydantic/i],
    ["Langfuse", /langfuse/i],
    ["mem0", /mem0/i],
    ["pytest", /pytest/i],
    ["ruff", /ruff/i],
    ["pyright", /pyright/i],
  ];
  const kinds = [];
  for (const [label, re] of pairs) if (re.test(text)) kinds.push(label);
  return kinds;
}

function parseManifest(root, relPath) {
  const base = path.posix.basename(relPath);
  const abs = path.join(root, relPath);

  if (base === "package.json") {
    const json = readJson(abs);
    if (!json) return { file: relPath, type: "node", parseError: true };
    const deps = { ...json.dependencies, ...json.devDependencies };
    const depNames = Object.keys(deps);
    const notable = depNames.filter((d) =>
      /^(react|vue|@angular|svelte|next|nuxt|vite|express|fastify|koa|@nestjs|tailwindcss|vitest|jest|@playwright|webpack|rollup|esbuild|typescript|zod|zustand|@tanstack\/react-query)$/.test(
        d,
      ),
    );
    return {
      file: relPath,
      type: "node",
      name: json.name ?? null,
      version: json.version ?? null,
      packageManager: json.packageManager ?? null,
      engines: json.engines ?? null,
      dependencyCount: depNames.length,
      notableDependencies: notable,
      scripts: json.scripts ?? {},
    };
  }

  const text = readText(abs);
  if (!text) return null;

  if (base === "pyproject.toml") {
    const depsBlock = /dependencies\s*=\s*\[([\s\S]*?)\]/m.exec(text)?.[1] ?? "";
    return {
      file: relPath,
      type: "python",
      name: /^\s*name\s*=\s*["']([^"']+)["']/m.exec(text)?.[1] ?? null,
      version: /^\s*version\s*=\s*["']([^"']+)["']/m.exec(text)?.[1] ?? null,
      requiresPython: /^\s*requires-python\s*=\s*["']([^"']+)["']/m.exec(text)?.[1] ?? null,
      dependencyCount: (depsBlock.match(/["'][^"']+["']/g) || []).length,
      kinds: detectPythonKinds(text),
      toolConfig: {
        pytest: /\[tool\.pytest/.test(text),
        ruff: /\[tool\.ruff/.test(text),
        pyright: /\[tool\.pyright/.test(text),
        black: /\[tool\.black/.test(text),
      },
    };
  }

  if (base === "requirements.txt") {
    const lines = text.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
    return { file: relPath, type: "python", dependencyCount: lines.length, kinds: detectPythonKinds(text) };
  }

  if (base === "go.mod") {
    return {
      file: relPath,
      type: "go",
      name: /^module\s+(\S+)/m.exec(text)?.[1] ?? null,
      version: /^go\s+(\S+)/m.exec(text)?.[1] ?? null,
      dependencyCount: (text.match(/^\s+[\w.\-/]+\s+v\d/gim) || []).length,
    };
  }

  if (base === "pom.xml") {
    return {
      file: relPath,
      type: "jvm",
      name: /<artifactId>([^<]+)</.exec(text)?.[1] ?? null,
      version: /<version>([^<]+)</.exec(text)?.[1] ?? null,
      dependencyCount: (text.match(/<dependency>/g) || []).length,
    };
  }

  if (base.startsWith("build.gradle")) {
    return { file: relPath, type: "jvm", dependencyCount: (text.match(/implementation\s*\(/g) || []).length };
  }

  return { file: relPath, type: "other" };
}

function lineOf(text, index) {
  let line = 1;
  const end = Math.min(index, text.length);
  for (let i = 0; i < end; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function collectRoutes(relPath, text) {
  const found = [];
  for (const { framework, re } of ROUTE_PATTERNS) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      const routePath = match[2] || "";
      if (!routePath || routePath === "*") continue;
      if (/\.(png|jpe?g|svg|gif|css|map)$/i.test(routePath)) continue;
      const rawMethod = (match[1] || "GET").toUpperCase();
      found.push({
        method: rawMethod === "ROUTE" ? "GET" : rawMethod,
        path: routePath,
        file: relPath,
        line: lineOf(text, match.index),
        framework,
        heuristic: true,
        confirmedBy: "regex on decorator/registration line",
      });
    }
  }
  return found;
}

function collectModels(relPath, text) {
  const found = [];

  for (const { kind, re } of TABLE_MODEL_PATTERNS) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      const name = match[1];
      if (!name || name.startsWith("_")) continue;
      found.push({
        name,
        bucket: "table",
        table: /__tablename__\s*=\s*["']([\w-]+)["']/.exec(text)?.[1] ?? null,
        kind,
        file: relPath,
        line: lineOf(text, match.index),
      });
    }
  }

  // Schema classes are only recorded when the file is clearly a schema/DTO surface
  // or the class is a Pydantic/serialization type.
  const isSchemaFile = /(schemas?|dto|types?|models?|contracts?|entities)\//i.test(relPath);
  if (isSchemaFile || /typescript|schema/i.test(relPath)) {
    for (const { kind, re } of SCHEMA_MODEL_PATTERNS) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(text)) !== null) {
        const name = match[1];
        if (!name || name.startsWith("_")) continue;
        if (/^(Props|State|Args|Options|Config|Params|Context)$/.test(name)) continue;
        found.push({
          name,
          bucket: "schema",
          table: null,
          kind,
          file: relPath,
          line: lineOf(text, match.index),
        });
      }
    }
  }

  return found;
}

function main() {
  const args = parseArgs();
  const root = path.resolve(typeof args.root === "string" ? args.root : process.cwd());
  const outRel = typeof args.out === "string" ? args.out : ".ai-team/facts.json";
  const quiet = Boolean(args.quiet);

  if (!fs.existsSync(root)) {
    console.error(`[scan] root not found: ${root}`);
    process.exit(2);
  }

  const { files, truncated, skipped } = walk(root);
  const textCache = new Map();
  const read = (relPath) => {
    if (!textCache.has(relPath)) textCache.set(relPath, readText(path.join(root, relPath)));
    return textCache.get(relPath);
  };

  const extCounts = {};
  const languageCounts = {};
  let sourceFiles = 0;
  let sourceLines = 0;
  let docCount = 0;

  for (const file of files) {
    const ext = path.posix.extname(file.path).toLowerCase();
    if (!ext) continue;
    extCounts[ext] = (extCounts[ext] || 0) + 1;
    const lang = LANGUAGE_BY_EXT[ext];
    if (lang) languageCounts[lang] = (languageCounts[lang] || 0) + 1;
    if (SOURCE_EXTS.has(ext) && isReadableText(file)) {
      sourceFiles += 1;
      sourceLines += countLines(read(file.path));
    }
    if (ext === ".md") docCount += 1;
  }

  const topLevelDirs = {};
  const secondLevel = {};
  for (const file of files) {
    const parts = file.path.split("/");
    if (parts.length < 2) continue;
    topLevelDirs[parts[0]] = (topLevelDirs[parts[0]] || 0) + 1;
    if (parts.length >= 3) {
      const key = `${parts[0]}/${parts[1]}`;
      secondLevel[key] = (secondLevel[key] || 0) + 1;
    }
  }

  const manifests = [];
  const nestedManifests = [];
  for (const relPath of MANIFESTS) {
    if (!fs.existsSync(path.join(root, relPath))) continue;
    const parsed = parseManifest(root, relPath);
    if (parsed) manifests.push(parsed);
  }
  for (const file of files) {
    const base = path.posix.basename(file.path);
    if (!file.path.includes("/") || !MANIFESTS.includes(base)) continue;
    if (manifests.some((m) => m.file === file.path)) continue;
    const parsed = parseManifest(root, file.path);
    if (parsed) nestedManifests.push(parsed);
  }

  const entrypoints = [];
  for (const candidate of ENTRYPOINT_CANDIDATES) {
    const hit = files.find((f) => f.path === candidate || f.path.endsWith(`/${candidate}`));
    if (hit) entrypoints.push({ path: hit.path, reason: "conventional entrypoint filename", heuristic: true });
  }
  for (const manifest of nestedManifests) {
    for (const key of Object.keys(manifest.scripts || {})) {
      if (!/^(start|dev|serve|main|run|build)$/i.test(key)) continue;
      entrypoints.push({
        path: manifest.file,
        reason: `package script "${key}": ${manifest.scripts[key]}`,
        heuristic: true,
      });
    }
  }

  const routes = [];
  const models = [];
  const testFiles = [];
  const docs = [];
  const routerMounts = [];

  for (const file of files) {
    const ext = path.posix.extname(file.path).toLowerCase();
    if (ext === ".md") {
      docs.push(file.path);
      continue;
    }
    if (!SOURCE_EXTS.has(ext)) continue;
    if (/\.d\.ts$|\.min\.(js|css)$/.test(file.path)) continue;
    if (/\.(test|spec)\.|(^|\/)tests?\//.test(file.path)) {
      testFiles.push(file.path);
      continue;
    }
    if (!isReadableText(file, 300_000)) continue;
    const text = read(file.path);
    if (!text) continue;
    routes.push(...collectRoutes(file.path, text));
    models.push(...collectModels(file.path, text));

    // `include_router(foo_router, prefix="/auth")` — needed to compute real paths.
    const includeRe = /include_router\(\s*([\w.]+)\s*(?:,\s*prefix\s*=\s*["']([^"']*)["'])?/g;
    let m;
    while ((m = includeRe.exec(text)) !== null) {
      routerMounts.push({
        file: file.path,
        router: m[1],
        prefix: m[2] ?? "",
        line: lineOf(text, m.index),
      });
    }
  }

  // Best-effort full route paths. Prefixes that come from settings are marked
  // unresolved rather than guessed.
  const routerVarByFile = new Map();
  for (const route of routes) {
    const varName = path.posix.basename(route.file).replace(/\.\w+$/, "");
    routerVarByFile.set(route.file, varName);
  }
  const resolvePrefix = (file, depth = 0) => {
    if (depth > 4) return { prefix: "", unresolved: true };
    const varName = routerVarByFile.get(file);
    if (!varName) return { prefix: "", unresolved: false };
    const mount = routerMounts.find((m) => m.router === `${varName}_router` || m.router === varName);
    if (!mount) return { prefix: "", unresolved: false };
    if (/settings\.|process\.env|ENV\[/.test(mount.prefix) || mount.prefix === "") {
      return { prefix: mount.prefix, unresolved: /settings\.|process\.env/.test(mount.prefix) };
    }
    return { prefix: mount.prefix, unresolved: false };
  };

  const routesWithPaths = routes.map((r) => {
    const { prefix, unresolved } = resolvePrefix(r.file);
    const joined = `${prefix}${r.path}`.replace(/\/{2,}/g, "/");
    return { ...r, mountPrefix: prefix || null, fullPath: joined, pathUnresolved: unresolved };
  });

  const ciFiles = [];
  for (const entry of CI_LOCATIONS) {
    const abs = path.join(root, entry.path);
    if (!fs.existsSync(abs)) continue;
    if (entry.dir) {
      for (const name of fs.readdirSync(abs)) {
        if (/\.(yml|yaml)$/.test(name)) ciFiles.push({ path: toPosix(`${entry.path}/${name}`), kind: entry.kind });
      }
    } else {
      ciFiles.push({ path: entry.path, kind: entry.kind });
    }
  }
  const ciCommands = [];
  for (const ci of ciFiles) {
    const text = read(ci.path) || "";
    for (const line of text.split("\n")) {
      const trimmed = line.trim().replace(/^-\s*/, "");
      if (/^(run:)?\s*(?:uv run |npm |pnpm |yarn |npx |pytest|go test|mvn |gradle |dotnet )/.test(trimmed)) {
        ciCommands.push({ file: ci.path, command: trimmed.replace(/^run:\s*/, "").replace(/^\s*-\s*/, "") });
      }
    }
  }

  const testFrameworks = [];
  for (const [name, re] of TEST_FRAMEWORK_HINTS) {
    const hit = files.some((f) => (isReadableText(f, 200_000) ? re.test(read(f.path)) : false));
    if (hit) testFrameworks.push(name);
  }

  const vcs = { available: false, branch: null, lastCommit: null, lastCommitDate: null, lastCommitSubject: null, dirty: null };
  const branch = git(root, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch) {
    vcs.available = true;
    vcs.branch = branch;
    const log = git(root, ["log", "-1", "--pretty=%h|%ad|%s", "--date=iso"]);
    if (log) {
      const [hash, date, ...rest] = log.split("|");
      vcs.lastCommit = hash;
      vcs.lastCommitDate = date;
      vcs.lastCommitSubject = rest.join("|");
    }
    vcs.dirty = (git(root, ["status", "--porcelain"]) || "").length > 0;
  }

  const risks = [];
  const allManifests = [...manifests, ...nestedManifests];
  if (!allManifests.length) risks.push("未找到依赖清单：构建命令无法从代码推断，需人工确认");
  if (!testFiles.length) risks.push("未检测到测试文件：质量门禁不可验证");
  if (!ciFiles.length) risks.push("未检测到 CI 配置：检查项可能只能靠本地手动执行");
  if (!routes.length) risks.push("启发式未识别到 HTTP 路由：API 契约需人工盘点或换用更精确的解析方式");
  if (!models.length) risks.push("启发式未识别到数据模型：数据概览可能不在本仓库范围内");
  if (models.length && !models.some((m) => m.bucket === "table")) {
    risks.push("仅识别到 schema 类型、未识别到持久化表：数据库概览需人工确认");
  }
  if (routerMounts.some((m) => m.prefix === "")) {
    risks.push("存在挂载前缀为空的子路由：完整 URL 需人工核对");
  }
  if (routesWithPaths.some((r) => r.pathUnresolved)) {
    risks.push("部分路由前缀来自运行时配置（settings/env）：文档中的完整路径标记为待确认");
  }
  const ciText = ciFiles.map((c) => read(c.path) || "").join("\n");
  if (ciText && testFiles.length && !/pytest|vitest|jest|go test|mvn |gradle |dotnet test/.test(ciText)) {
    risks.push("存在测试文件但 CI 未运行测试：测试尚未进入门禁");
  }
  if (nestedManifests.length) {
    risks.push(`检测到多个构建根：${nestedManifests.map((m) => m.file).join(", ")}，需分别验证`);
  }
  if (truncated) risks.push("文件遍历被截断：清单不完整");

  const facts = {
    kitVersion: KIT_VERSION,
    generatedAt: new Date().toISOString(),
    // Store a repo-relative marker, not an absolute machine path: facts.json is
    // committed as an evidence baseline and must not leak local paths.
    rootLabel: path.basename(root),
    vcs,
    totals: {
      files: files.length,
      sourceFiles,
      sourceLines,
      docs: docCount,
      skippedDirs: skipped,
      truncated,
    },
    languages: Object.entries(languageCounts)
      .map(([name, count]) => ({ name, files: count }))
      .sort((a, b) => b.files - a.files),
    extensions: Object.entries(extCounts)
      .map(([ext, count]) => ({ ext, files: count }))
      .sort((a, b) => b.files - a.files)
      .slice(0, 15),
    topLevelDirs: Object.entries(topLevelDirs)
      .map(([dir, count]) => ({ dir, files: count }))
      .sort((a, b) => b.files - a.files),
    secondLevelDirs: Object.entries(secondLevel)
      .map(([dir, count]) => ({ dir, files: count }))
      .sort((a, b) => b.files - a.files)
      .slice(0, 40),
    manifests,
    nestedManifests,
    entrypoints,
    routes: routesWithPaths,
    routerMounts,
    models: {
      tables: models.filter((m) => m.bucket === "table"),
      schemas: models.filter((m) => m.bucket === "schema"),
    },
    tests: { fileCount: testFiles.length, frameworks: testFrameworks, samples: testFiles.slice(0, 25) },
    ci: { files: ciFiles, commands: ciCommands.slice(0, 45) },
    docs: { count: docCount, samples: docs.slice(0, 30), hasDocsAi: docs.some((d) => d.startsWith("docs/ai/")) },
    risks,
    heuristics: true,
  };

  writeJson(path.join(root, outRel), facts);

  if (!quiet) {
    const langs = facts.languages.map((l) => `${l.name}(${l.files})`).join(", ") || "n/a";
    const out = [
      "",
      `ai-team scan · ${facts.rootLabel}`,
      `  files=${facts.totals.files} source=${facts.totals.sourceFiles} lines≈${facts.totals.sourceLines} langs=${langs}`,
      `  manifests=${allManifests.map((m) => m.file).join(", ") || "none"}`,
      `  routes=${routesWithPaths.length} tables=${facts.models.tables.length} schemas=${facts.models.schemas.length} tests=${testFiles.length} ci=${ciFiles.length} docs=${docCount}`,
      `  entrypoints=${entrypoints.map((e) => e.path).join(", ") || "none"}`,
      `  -> ${outRel}`,
      risks.length ? `  risks:\n${risks.map((r) => `    - ${r}`).join("\n")}` : "  risks: none",
      "",
    ];
    console.log(out.join("\n"));
  }

  console.log(`SCAN_OK ${toPosix(outRel)}`);
}

main();
