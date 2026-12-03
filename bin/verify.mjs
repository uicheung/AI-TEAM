#!/usr/bin/env node
/**
 * ai-team verify — machine-checkable acceptance for generated knowledge docs.
 *
 * This is the "怎么验收" step from the playbook, turned into a script. It refuses
 * to pass documentation that has no code evidence, so an AI cannot hand back a
 * plausible-looking but fabricated RepoWiki.
 *
 * Usage:
 *   node ai-team/bin/verify.mjs                       # verify docs/ai against .ai-team/facts.json
 *   node ai-team/bin/verify.mjs --stage 1
 *   node ai-team/bin/verify.mjs --strict              # any "待确认" fails the run
 *   node ai-team/bin/verify.mjs --accept-unknowns     # allow the "待确认" count to rise (human-approved)
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/walk.mjs";

const BIN_DIR = path.dirname(fileURLToPath(import.meta.url));

const REQUIRED_STAGE1_DOCS = [
  "docs/ai/README.md",
  "docs/ai/project-overview.md",
  "docs/ai/architecture.md",
  "docs/ai/module-index.md",
  "docs/ai/dependency-map.md",
  "docs/ai/api-overview.md",
  "docs/ai/database-overview.md",
  "docs/ai/coverage.md",
  "docs/ai/known-issues.md",
];

const REQUIRED_SECTIONS = {
  "docs/ai/README.md": [/索引|index/i, /维护|maintain|owner/i, /待确认|unknown|pending/i],
  "docs/ai/project-overview.md": [/技术栈|tech stack|language/i, /运行|run|entry|命令/i, /目录|structure|tree/i],
  "docs/ai/architecture.md": [/模块|module|component|分层/i, /数据流|data flow|request|请求|生命周期/i],
  "docs/ai/module-index.md": [/职责|responsibility|purpose|responsibility/i, /路径|path|file|目录|入口/i],
  "docs/ai/dependency-map.md": [/依赖|depend/i],
  "docs/ai/api-overview.md": [/[A-Z]+ \/\S+|method|路由|route/i],
  "docs/ai/database-overview.md": [/表|table|model/i],
  "docs/ai/coverage.md": [/覆盖率|coverage|验证/i],
  "docs/ai/known-issues.md": [/风险|risk|issue|问题/i],
};

/** File-path-looking tokens inside a markdown doc: `app/main.py`, `src/x/y.ts:12`. */
const PATH_TOKEN_RE = /(?:^|[\s`(（,])([a-zA-Z0-9_@./-]{1,120}\.(?:py|ts|tsx|js|jsx|mjs|go|java|kt|cs|rb|php|rs|vue|svelte|sql|yaml|yml|toml|json))\b/g;

function readFileSafe(absPath) {
  try {
    return fs.readFileSync(absPath, "utf8");
  } catch {
    return null;
  }
}

/**
 * Strip HTML comments and fenced code blocks that only contain unfilled
 * `<!-- AI-FILL -->` scaffolding — instructions inside a TODO comment are not
 * claims about the codebase and must not count as evidence.
 */
function stripNonClaims(markdown) {
  return markdown.replace(/<!--[\s\S]*?-->/g, " ");
}

function pathExistsInRepo(root, candidate) {
  const normalized = candidate.replace(/^\.\//, "").replace(/:.*$/, "");
  if (!normalized.includes("/") && !normalized.includes(".")) return false;
  return fs.existsSync(path.join(root, normalized));
}

// ── Machine-maintained stats in docs/ai/coverage.md ─────────────────────────
// The "覆盖率（机器可算部分）" section is owned by verify, not hand-edited. This
// stops the summary numbers (route/table/link counts, unknown count) from
// silently drifting out of sync with the latest scan. The same block also stores
// the "unknowns" waterline so verify can enforce that 待确认 items only shrink.
const STATS_BEGIN = "<!-- VERIFY-STATS-BEGIN -->";
const STATS_END = "<!-- VERIFY-STATS-END -->";

/** Extract and parse the JSON inside the VERIFY-STATS block, or null. */
function parseStatsBlock(content) {
  if (typeof content !== "string") return null;
  const start = content.indexOf(STATS_BEGIN);
  const end = content.indexOf(STATS_END);
  if (start === -1 || end === -1 || end < start) return null;
  const inner = content.slice(start + STATS_BEGIN.length, end);
  const jsonText = inner.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  if (!jsonText) return null;
  try {
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
}

/** Render the VERIFY-STATS block for a stats object (pretty-printed JSON). */
function renderStatsBlock(stats) {
  return `${STATS_BEGIN}\n\`\`\`json\n${JSON.stringify(stats, null, 2)}\n\`\`\`\n${STATS_END}`;
}

/** Replace the VERIFY-STATS block in place; returns null when the anchors are missing. */
function syncStatsBlock(content, stats) {
  const start = content.indexOf(STATS_BEGIN);
  const end = content.indexOf(STATS_END);
  if (start === -1 || end === -1 || end < start) return null;
  return content.slice(0, start) + renderStatsBlock(stats) + content.slice(end + STATS_END.length);
}

function main() {
  const args = parseArgs();
  const root = path.resolve(typeof args.root === "string" ? args.root : process.cwd());
  const stage = String(args.stage ?? "1");
  const strict = Boolean(args.strict);
  const ci = Boolean(args.ci);
  const acceptUnknowns = Boolean(args["accept-unknowns"]);
  const factsPath = path.join(root, ".ai-team/facts.json");
  if (!fs.existsSync(factsPath)) {
    // facts.json is a generated artifact and deliberately not committed; rebuild
    // it on demand so a fresh clone / CI checkout can still verify.
    const scan = spawnSync(process.execPath, [path.join(BIN_DIR, "scan.mjs"), "--root", root, "--quiet"], {
      stdio: "pipe",
      encoding: "utf8",
      windowsHide: true,
    });
    if (scan.status !== 0) {
      console.error(`[verify] FAIL: 无法生成 facts.json\n${scan.stderr || scan.stdout || ""}`);
      process.exit(2);
    }
    console.log("[verify] facts.json 缺失，已自动执行 scan");
  }
  const facts = readFileSafe(factsPath);
  if (!facts) {
    console.error("[verify] FAIL: .ai-team/facts.json 缺失，请先运行 `node ai-team/bin/scan.mjs`");
    process.exit(2);
  }
  const parsedFacts = JSON.parse(facts);

  const results = [];
  const fail = (check, detail) => results.push({ check, status: "FAIL", detail });
  const pass = (check, detail) => results.push({ check, status: "PASS", detail });
  const warn = (check, detail) => results.push({ check, status: "WARN", detail });

  if (stage !== "1") {
    warn("stage", `当前 verify 只实现阶段 1 的自动校验，收到 stage=${stage}`);
  }

  // 1. Required files exist and are non-trivial.
  for (const rel of REQUIRED_STAGE1_DOCS) {
    const content = readFileSafe(path.join(root, rel));
    if (content === null) {
      fail("file-exists", `缺少 ${rel}`);
      continue;
    }
    if (content.trim().length < 400) {
      fail("file-content", `${rel} 内容过少（${content.trim().length} 字符），疑似占位`);
      continue;
    }
    pass("file-exists", rel);
  }

  // 2. Required sections present.
  for (const [rel, patterns] of Object.entries(REQUIRED_SECTIONS)) {
    const content = readFileSafe(path.join(root, rel));
    if (!content) continue;
    const missing = patterns.filter((p) => !p.test(content));
    if (missing.length) fail("sections", `${rel} 缺少章节：${missing.map((p) => p.source).join(" / ")}`);
    else pass("sections", rel);
  }

  // 3. Every referenced source path must actually exist (anti-hallucination).
  //    Comments are stripped first: scaffold instructions are not claims.
  let totalRefs = 0;
  let badRefs = 0;
  const badSamples = [];
  for (const rel of REQUIRED_STAGE1_DOCS) {
    const raw = readFileSafe(path.join(root, rel));
    if (!raw) continue;
    const content = stripNonClaims(raw);
    for (const match of content.matchAll(PATH_TOKEN_RE)) {
      const candidate = match[1];
      if (/^(http|https)/.test(candidate)) continue;
      if (!/^[a-zA-Z0-9_@]/.test(candidate)) continue;
      totalRefs += 1;
      if (!pathExistsInRepo(root, candidate)) {
        badRefs += 1;
        if (badSamples.length < 10) badSamples.push(`${rel}: ${candidate}`);
      }
    }
  }
  if (totalRefs === 0) {
    fail("evidence", "文档中没有任何文件路径引用：无法证明结论来自真实代码");
  } else if (badRefs > 0) {
    fail("evidence", `有 ${badRefs}/${totalRefs} 个路径引用在仓库中不存在，例：${badSamples.join("; ")}`);
  } else {
    pass("evidence", `${totalRefs} 个文件路径引用全部存在于仓库`);
  }

  // 3b. Markdown link targets must resolve relative to the document's own
  // directory. Docs use `[x](../../app/main.py:12)` style, which the bare-path
  // scanner above cannot see.
  let linkTotal = 0;
  const badLinks = [];
  for (const rel of REQUIRED_STAGE1_DOCS) {
    const raw = readFileSafe(path.join(root, rel));
    if (!raw) continue;
    const docDir = path.dirname(path.join(root, rel));
    for (const match of raw.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      linkTotal += 1;
      const withoutAnchor = target.split("#")[0];
      // Drop a trailing `:line` / `:line:col` suffix used for evidence links.
      const withoutLine = withoutAnchor.replace(/:\d+(?::\d+)?$/, "");
      if (!withoutLine) continue;
      const abs = path.resolve(docDir, withoutLine);
      if (!fs.existsSync(abs)) badLinks.push(`${rel} → ${target}`);
    }
  }
  if (badLinks.length) {
    fail("link-targets", `${badLinks.length}/${linkTotal} 个链接指向不存在的路径，例：${badLinks.slice(0, 5).join(" | ")}`);
  } else if (linkTotal) {
    pass("link-targets", `${linkTotal} 个文档链接全部可达`);
  } else {
    warn("link-targets", "文档中未使用相对链接（建议用链接而非裸路径）");
  }

  // 4. API overview must cover the routes the scanner actually found.
  const apiDoc = readFileSafe(path.join(root, "docs/ai/api-overview.md")) || "";
  const scannedRoutes = parsedFacts.routes || [];
  const missingRoutes = scannedRoutes.filter((r) => {
    const p = r.fullPath || r.path;
    if (p === "/" || p === "/health") return false;
    return !apiDoc.includes(p);
  });
  if (scannedRoutes.length && missingRoutes.length) {
    const ratio = 1 - missingRoutes.length / scannedRoutes.length;
    const detail = `API 文档覆盖 ${(ratio * 100).toFixed(0)}%：遗漏 ${missingRoutes.length}/${scannedRoutes.length}，例 ${missingRoutes
      .slice(0, 8)
      .map((r) => `${r.method} ${r.fullPath || r.path}`)
      .join(", ")}`;
    if (missingRoutes.length > Math.ceil(scannedRoutes.length * 0.2)) fail("api-coverage", detail);
    else warn("api-coverage", detail);
  } else if (scannedRoutes.length) {
    pass("api-coverage", `${scannedRoutes.length} 条扫描到的路由出现在文档中`);
  }

  // 5. Database overview must name the tables the scanner actually found.
  const dbDoc = readFileSafe(path.join(root, "docs/ai/database-overview.md")) || "";
  const tables = (parsedFacts.models && parsedFacts.models.tables) || [];
  const missingTables = tables.filter((t) => !dbDoc.includes(t.name));
  if (tables.length && missingTables.length) {
    fail("db-coverage", `遗漏数据模型：${missingTables.map((t) => t.name).join(", ")}`);
  } else if (tables.length) {
    pass("db-coverage", `${tables.length} 个数据表全部出现在文档中`);
  } else {
    warn("db-coverage", "扫描未发现数据表，已在文档中说明即可");
  }

  // 6. Module index must reference directories that exist.
  const moduleDoc = readFileSafe(path.join(root, "docs/ai/module-index.md")) || "";
  const dirMatches = [...moduleDoc.matchAll(/`([a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*\/)`/g)].map((m) => m[1]);
  const badDirs = dirMatches.filter((d) => !fs.existsSync(path.join(root, d)));
  if (dirMatches.length && badDirs.length) {
    fail("module-dirs", `模块索引引用了不存在的目录：${badDirs.slice(0, 8).join(", ")}`);
  } else if (dirMatches.length) {
    pass("module-dirs", `${dirMatches.length} 个目录引用全部存在`);
  } else {
    warn("module-dirs", "模块索引未使用 `dir/` 形式标注路径");
  }

  // 7. Scaffold slots must be filled: this is the real "stage 1 done" signal.
  const unfilled = [];
  for (const rel of REQUIRED_STAGE1_DOCS) {
    const raw = readFileSafe(path.join(root, rel));
    if (!raw) continue;
    for (const match of raw.matchAll(/<!--\s*AI-FILL[^>]*-->/g)) {
      unfilled.push(`${rel}: ${match[0].slice(0, 60)}`);
    }
    for (const match of raw.matchAll(/`<!--\s*path\s*-->`/g)) {
      unfilled.push(`${rel}: 空路径占位`);
    }
  }
  if (unfilled.length) {
    fail(
      "ai-fill",
      `仍有 ${unfilled.length} 处分析槽未填写（阶段 1 未完成），例：${unfilled.slice(0, 5).join(" | ")}`,
    );
  } else {
    pass("ai-fill", "所有分析槽均已填写");
  }

  // 8. Unknowns must be tracked, not hidden.
  const allText = REQUIRED_STAGE1_DOCS.map((rel) => readFileSafe(path.join(root, rel)) || "").join("\n");
  const unknownCount = (allText.match(/待确认/g) || []).length;
  if (strict && unknownCount > 0) {
    fail("unknowns", `strict 模式：仍有 ${unknownCount} 处「待确认」`);
  } else {
    pass("unknowns", `记录 ${unknownCount} 处「待确认」（必须由人工闭环，见 docs/ai/coverage.md）`);
  }

  // 8. Registered skill copies must not drift from the kit's source of truth.
  const kitSkillsDir = path.join(root, "ai-team/skills");
  const registeredDirs = [".github/skills", ".agents/skills", ".claude/skills"];
  const drifted = [];
  if (fs.existsSync(kitSkillsDir)) {
    for (const dir of registeredDirs) {
      const abs = path.join(root, dir);
      if (!fs.existsSync(abs)) continue;
      for (const kitskill of fs.readdirSync(kitSkillsDir, { withFileTypes: true })) {
        if (!kitskill.isDirectory()) continue;
        const registered = path.join(abs, kitskill.name, "SKILL.md");
        if (!fs.existsSync(registered)) continue;
        const source = readFileSafe(path.join(kitSkillsDir, kitskill.name, "SKILL.md")) || "";
        const copy = readFileSafe(registered) || "";
        if (source.trim() !== copy.trim()) drifted.push(`${dir}/${kitskill.name}/SKILL.md`);
      }
    }
  }
  if (drifted.length) {
    warn(
      "skill-sync",
      `${drifted.length} 个已注册技能与 ai-team/skills 不一致，重跑 \`node ai-team/bin/install.mjs --register ... --force\`：${drifted.slice(0, 4).join(", ")}`,
    );
  } else if (fs.existsSync(kitSkillsDir)) {
    pass("skill-sync", "已注册技能与 ai-team/skills 一致");
  }

  // 9. Docs must not be stale relative to the scan.
  const factsAge = Date.now() - Date.parse(parsedFacts.generatedAt || 0);
  if (factsAge > 1000 * 60 * 60 * 24 * 7) {
    warn("freshness", `facts.json 已超过 7 天（${new Date(parsedFacts.generatedAt).toISOString()}），建议重跑 scan`);
  } else {
    pass("freshness", `facts.json 生成于 ${parsedFacts.generatedAt}`);
  }

  // 10. Machine-maintained stats + 待确认 monotonicity (docs/ai/coverage.md).
  const skillCount = fs.existsSync(kitSkillsDir)
    ? fs.readdirSync(kitSkillsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).length
    : 0;

  const stats = {
    routes: { covered: scannedRoutes.length - missingRoutes.length, total: scannedRoutes.length },
    tables: { covered: tables.length - missingTables.length, total: tables.length },
    moduleDirs: { covered: dirMatches.length - badDirs.length, total: dirMatches.length },
    evidencePaths: { covered: totalRefs - badRefs, total: totalRefs },
    links: { covered: linkTotal - badLinks.length, total: linkTotal },
    aiFillUnfilled: unfilled.length,
    skillsSynced: { covered: skillCount - drifted.length, total: skillCount },
    unknowns: unknownCount,
  };

  const coveragePath = path.join(root, "docs/ai/coverage.md");
  const coverageRaw = readFileSafe(coveragePath);
  const oldStats = coverageRaw ? parseStatsBlock(coverageRaw) : null;
  const oldUnknowns = oldStats && Number.isInteger(oldStats.unknowns) ? oldStats.unknowns : null;

  let keepOldWaterline = false;
  if (oldUnknowns === null) {
    pass("unknowns-trend", `建立待确认基线 = ${unknownCount}`);
  } else if (unknownCount > oldUnknowns && !acceptUnknowns) {
    fail(
      "unknowns-trend",
      `待确认由 ${oldUnknowns} 增至 ${unknownCount}：先闭环旧项，或人工确认后重跑 \`verify.mjs --accept-unknowns\``,
    );
    keepOldWaterline = true;
  } else if (unknownCount > oldUnknowns && acceptUnknowns) {
    pass("unknowns-trend", `待确认由 ${oldUnknowns} 增至 ${unknownCount}（已 --accept-unknowns 接受新水位）`);
  } else if (unknownCount < oldUnknowns) {
    pass("unknowns-trend", `待确认由 ${oldUnknowns} 收敛至 ${unknownCount}（水位更新）`);
  } else {
    pass("unknowns-trend", `待确认保持 ${unknownCount} 不变（未新增）`);
  }

  if (coverageRaw) {
    const writeStats = keepOldWaterline ? { ...stats, unknowns: oldUnknowns } : stats;
    const synced = syncStatsBlock(coverageRaw, writeStats);
    if (synced === null) {
      fail("coverage-stats", `coverage.md 缺少 ${STATS_BEGIN} 机器区段，请用 init.mjs 重新生成或手动补齐锚点`);
    } else {
      if (synced !== coverageRaw) fs.writeFileSync(coveragePath, synced, "utf8");
      pass(
        "coverage-stats",
        `routes ${stats.routes.covered}/${stats.routes.total} · tables ${stats.tables.covered}/${stats.tables.total} · dirs ${stats.moduleDirs.covered}/${stats.moduleDirs.total} · paths ${stats.evidencePaths.covered}/${stats.evidencePaths.total} · links ${stats.links.covered}/${stats.links.total} · skills ${stats.skillsSynced.covered}/${stats.skillsSynced.total} · unfilled ${stats.aiFillUnfilled} · unknowns ${stats.unknowns}`,
      );
    }
  } else {
    fail("coverage-stats", "coverage.md 不可读，无法回写机器区段");
  }

  // Report.
  const counts = { PASS: 0, WARN: 0, FAIL: 0 };
  for (const r of results) counts[r.status] += 1;

  const lines = ["", `ai-team verify · stage ${stage} · ${parsedFacts.rootLabel}`, ""];
  for (const r of results) {
    const icon = r.status === "PASS" ? "OK  " : r.status === "WARN" ? "WARN" : "FAIL";
    lines.push(`  [${icon}] ${r.check.padEnd(14)} ${r.detail}`);
  }
  lines.push("", `  PASS=${counts.PASS} WARN=${counts.WARN} FAIL=${counts.FAIL}`, "");
  console.log(lines.join("\n"));

  if (counts.FAIL > 0) {
    console.log(`VERIFY_FAILED checks=${counts.FAIL}`);
    process.exit(1);
  }
  // `--strict` is the only mode that treats WARN as failure: some warnings are
  // legitimate (a repo with no database genuinely has no tables).
  if (strict && counts.WARN > 0) {
    console.log(`VERIFY_FAILED_STRICT warnings=${counts.WARN}（--strict 不接受 WARN）`);
    process.exit(1);
  }
  if (ci && counts.WARN > 0) {
    console.log(`VERIFY_OK checks=${counts.PASS} warnings=${counts.WARN}（CI 通过，请人工查看上述 WARN）`);
    return;
  }
  console.log(`VERIFY_OK checks=${counts.PASS} warnings=${counts.WARN}`);
}

main();
