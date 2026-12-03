#!/usr/bin/env node
/**
 * ai-team init — bootstrap a project knowledge base (docs/ai) from real facts.
 *
 * Design intent: the script writes only *derived* facts plus explicit
 * `<!-- AI-FILL -->` slots. The AI must fill the analysis slots; `verify` fails
 * while any slot is still empty. This separates "evidence" (machine) from
 * "judgement" (agent) and makes fabrication detectable.
 *
 * Usage:
 *   node ai-team/bin/init.mjs
 *   node ai-team/bin/init.mjs --root ../other-repo --force
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ensureDir, parseArgs, writeJson } from "./lib/walk.mjs";

const DOCS_DIR = "docs/ai";
const DATE = new Date().toISOString().slice(0, 10);

function header(title, facts, extra = "") {
  return `# ${title}

> 生成日期：${DATE} · 仓库：\`${facts.rootLabel}\` · 依据：\`.ai-team/facts.json\`（kit ${facts.kitVersion}）
>
> 本文件由 \`ai-team/bin/init.mjs\` 生成骨架。**所有 \`<!-- AI-FILL -->\` 标记必须由分析者用代码依据填写**，
> 未填写的文件会被 \`ai-team/bin/verify.mjs\` 判定为不合格。
${extra}
`;
}

function table(rows, cols) {
  const head = `| ${cols.join(" | ")} |`;
  const sep = `| ${cols.map(() => "---").join(" | ")} |`;
  return [head, sep, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
}

function writeDoc(root, relPath, content, force) {
  const abs = path.join(root, relPath);
  if (fs.existsSync(abs) && !force) return { relPath, action: "skipped (exists)" };
  ensureDir(path.dirname(abs));
  fs.writeFileSync(abs, `${content.trimEnd()}\n`, "utf8");
  return { relPath, action: "written" };
}

function main() {
  const args = parseArgs();
  const root = path.resolve(typeof args.root === "string" ? args.root : process.cwd());
  const force = Boolean(args.force);

  const factsPath = path.join(root, ".ai-team/facts.json");
  if (!fs.existsSync(factsPath)) {
    console.log("[init] facts 缺失，先执行 scan ...");
    const scan = spawnSync(process.execPath, [path.join(root, "ai-team/bin/scan.mjs"), "--root", root, "--quiet"], {
      stdio: "inherit",
      windowsHide: true,
    });
    if (scan.status !== 0) {
      console.error("[init] scan 失败，终止");
      process.exit(1);
    }
  }
  const facts = JSON.parse(fs.readFileSync(factsPath, "utf8"));

  const langs = facts.languages.map((l) => `${l.name} (${l.files} 文件)`).join("、");
  const manifests = [...facts.manifests, ...facts.nestedManifests];
  const tables = facts.models.tables || [];
  const schemas = facts.models.schemas || [];
  const routes = facts.routes || [];

  const results = [];

  // ── README (index) ────────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/README.md`,
      `${header("项目知识库索引（RepoWiki）", facts)}
## 这套文档解决什么问题

> **读者**：新加入的 AI Agent、新同事、以及改需求前的你自己。
> **规则**：没有代码依据的结论不允许写入；无法确认的标「待确认」。

## 文档索引

${table(
  [
    ["[project-overview.md](./project-overview.md)", "技术栈、目录结构、启动方式", "新人第一个该读的"],
    ["[architecture.md](./architecture.md)", "模块划分与请求数据流", "改架构前必读"],
    ["[module-index.md](./module-index.md)", "每个模块的职责与入口文件", "定位改动点"],
    ["[dependency-map.md](./dependency-map.md)", "模块/服务之间的依赖方向", "评估影响面"],
    ["[api-overview.md](./api-overview.md)", "HTTP 接口清单与挂载前缀", "前后端对接"],
    ["[database-overview.md](./database-overview.md)", "数据表、关系与迁移", "改数据前必读"],
    ["[business-flows/](./business-flows/)", "核心业务流程的分步调用链", "理解端到端行为"],
    ["[adr/](./adr/)", "架构决策记录", "理解为什么这样设计"],
    ["[known-issues.md](./known-issues.md)", "已知风险与历史坑", "排障"],
    ["[coverage.md](./coverage.md)", "知识覆盖率与待人工确认清单", "验收依据"],
  ],
  ["文档", "内容", "何时读"],
)}

## 维护机制

| 触发条件 | 必须更新的文档 | 负责人 |
| --- | --- | --- |
| 新增/删除模块或目录 | module-index.md、architecture.md | <!-- AI-FILL: 填写团队实际负责人角色 --> |
| 新增/修改接口 | api-overview.md（含请求/响应字段） | <!-- AI-FILL --> |
| 修改数据模型或迁移 | database-overview.md | <!-- AI-FILL --> |
| 出现新架构决策 | 新增 \`adr/NNNN-<topic>.md\` | <!-- AI-FILL --> |
| 确认新故障案例 | known-issues.md | <!-- AI-FILL --> |

> 不为一个 CSS 改动重新生成整份 Wiki。只更新受影响的知识。

## 待确认事项

- 见 [coverage.md](./coverage.md) 的「待人工确认清单」。该清单必须随每次 \`verify\` 收敛。
`,
      force,
    ),
  );

  // ── project-overview ─────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/project-overview.md`,
      `${header("项目概览", facts)}
## 一句话概述

<!-- AI-FILL: 用 2-3 句说清这个项目对外提供什么能力、给谁用。不能照抄 README 标题。 -->

## 技术栈

| 维度 | 事实（来自扫描） |
| --- | --- |
| 语言分布 | ${langs || "未识别"} |
| 源文件数 | ${facts.totals.sourceFiles} |
| 源码行数（估算） | ${facts.totals.sourceLines} |
| 依赖清单 | ${manifests.map((m) => `\`${m.file}\``).join("、") || "未找到"} |
| 包管理器 | ${manifests
        .map((m) => m.packageManager || (m.type === "python" ? "pip/uv" : m.type === "go" ? "go modules" : "-"))
        .join("、") || "-"} |
| 运行时版本约束 | ${manifests.map((m) => m.requiresPython || (m.engines && m.engines.node) || "-").join("、")} |
| CI | ${facts.ci.files.map((c) => `\`${c.path}\``).join("、") || "无"} |
| 测试框架 | ${facts.tests.frameworks.join("、") || "未识别"} |
| 测试文件数 | ${facts.tests.fileCount} |

### 关键依赖与用途

<!-- AI-FILL: 从依赖清单中挑出 5-10 个真正影响架构的依赖，说明它在本项目中的**实际用途**（不是通用介绍）。必须引用具体文件作为证据。 -->

| 依赖 | 在本项目中的作用 | 证据文件 |
| --- | --- | --- |
| <!-- AI-FILL --> | <!-- AI-FILL --> | \`<!-- path -->\` |

## 目录结构

\`.ai-team/facts.json\` 实测的一级目录（文件数）：

${table(
  facts.topLevelDirs.slice(0, 20).map((d) => [`\`${d.dir}/\``, String(d.files), "<!-- AI-FILL: 这个目录负责什么 -->"]),
  ["目录", "文件数", "职责"],
)}

### 二级目录明细（节选）

${table(
  facts.secondLevelDirs.slice(0, 25).map((d) => [`\`${d.dir}/\``, String(d.files)]),
  ["目录", "文件数"],
)}

## 如何运行

<!-- AI-FILL: 从 Makefile / package.json scripts / CI 中提取**真实可执行**的命令，并说明前置条件（数据库、环境变量文件）。不确定的命令不要写。 -->

| 目的 | 命令 | 依据 |
| --- | --- | --- |
${(facts.ci.commands || []).slice(0, 10).map((c) => [`校验/构建`, `\`${c.command}\``, `\`${c.file}\``]).join("\n") || "| <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> |"}

## 入口文件

${table(
  facts.entrypoints.map((e) => [`\`${e.path}\``, e.reason]),
  ["文件", "判定依据"],
)}

## 环境与配置

<!-- AI-FILL: 列出配置来源（.env 文件、settings 类、config 目录），说明哪些是必填、哪些有默认值。禁止粘贴密钥值。 -->

## 待确认

${facts.risks.map((r) => `- [ ] ${r}`).join("\n") || "- 无"}
`,
      force,
    ),
  );

  // ── architecture ────────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/architecture.md`,
      `${header("架构说明", facts)}
## 系统组成

<!-- AI-FILL: 画一张真实的模块/分层图（mermaid），节点名必须对应真实目录或文件。 -->

\`\`\`mermaid
graph TB
    Client["<!-- AI-FILL: 客户端形态 -->"]
    API["<!-- AI-FILL: 入口层，指向真实文件 -->"]
    Domain["<!-- AI-FILL: 领域/服务层 -->"]
    Store[("<!-- AI-FILL: 存储 -->")]
    Client --> API --> Domain --> Store
\`\`\`

## 分层与依赖方向

<!-- AI-FILL: 说明分层规则（如 api → services → models），并指出**代码中真实存在的**越层调用（有则列出，无则写"未发现"）。 -->

| 层 | 真实目录 | 允许依赖 | 禁止依赖 |
| --- | --- | --- | --- |
| <!-- AI-FILL --> | \`<!-- path -->\` | <!-- AI-FILL --> | <!-- AI-FILL --> |

## 请求生命周期（端到端）

<!-- AI-FILL: 挑一个真实接口，从 HTTP 入口一路写到存储/LLM 调用，每一步给出文件与函数。不要凭空概括。 -->

${routes
  .slice(0, 3)
  .map(
    (r) =>
      `### \`${r.method} ${r.fullPath || r.path}\` — \`${r.file}:${r.line}\`

1. 入口：\`${r.file}\` 第 ${r.line} 行
2. <!-- AI-FILL: 中间件/依赖注入链 -->
3. <!-- AI-FILL: 业务处理 -->
4. <!-- AI-FILL: 副作用（DB 写入 / 外部调用 / 事件） -->
5. <!-- AI-FILL: 响应构造 -->
`,
  )
  .join("\n") || "<!-- AI-FILL: 无 HTTP 路由时，说明主要入口（CLI / 定时任务 / 事件消费者） -->\n"}

## 横切机制

| 机制 | 实现位置 | 说明 |
| --- | --- | --- |
| 鉴权 | <!-- AI-FILL: 文件 --> | <!-- AI-FILL --> |
| 错误处理 | <!-- AI-FILL --> | <!-- AI-FILL --> |
| 日志 | <!-- AI-FILL --> | <!-- AI-FILL --> |
| 配置加载 | <!-- AI-FILL --> | <!-- AI-FILL --> |
| 缓存 | <!-- AI-FILL --> | <!-- AI-FILL --> |
| 可观测性 | <!-- AI-FILL --> | <!-- AI-FILL --> |

## 已知架构约束

<!-- AI-FILL: 列出"不能随便动"的结构性约束，以及违反后的后果。每条都要有代码依据。 -->
`,
      force,
    ),
  );

  // ── module-index ────────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/module-index.md`,
      `${header("模块索引", facts)}
> 判定“模块”的标准：一个可独立说明职责的目录或文件族。避免把每个文件都列成模块。

${table(
  facts.secondLevelDirs
    .slice(0, 30)
    .map((d) => [
      `\`${d.dir}/\``,
      String(d.files),
      "<!-- AI-FILL: 职责（一句话） -->",
      "<!-- AI-FILL: 主要入口文件 -->",
      "<!-- AI-FILL: 依赖谁 / 被谁依赖 -->",
    ]),
  ["目录", "文件数", "职责", "入口文件", "依赖关系"],
)}

## 模块边界规则

<!-- AI-FILL: 说明哪些目录属于"公共层"可以直接被引用，哪些属于"内部实现"禁止跨模块引用。 -->

## 高频改动区

<!-- AI-FILL: 结合 git 历史或代码组织，指出改动最频繁的模块，提示评审关注点。 -->
`,
      force,
    ),
  );

  // ── dependency-map ──────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/dependency-map.md`,
      `${header("依赖关系图", facts)}
## 构建期依赖（包级）

${table(
  manifests
    .filter((m) => m.dependencyCount !== null && m.dependencyCount !== undefined)
    .map((m) => [`\`${m.file}\``, m.type, String(m.dependencyCount)]),
  ["清单文件", "生态", "依赖数量"],
)}

<!-- AI-FILL: 指出版本约束上的坑（锁定文件、私有源、需要系统库的包），并给出证据。 -->

## 运行期依赖（服务级）

| 依赖服务 | 用途 | 连接配置来源 | 不可用时的行为 |
| --- | --- | --- | --- |
| <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL: 环境变量名，不写值 --> | <!-- AI-FILL --> |

## 模块间依赖

<!-- AI-FILL: 用 mermaid 画出真实模块依赖，并在文字中说明是否存在循环依赖。 -->

\`\`\`mermaid
graph LR
    A["<!-- AI-FILL -->"] --> B["<!-- AI-FILL -->"]
\`\`\`

## 变更影响规则

<!-- AI-FILL: 给出"改 X 必须检查 Y"的具体映射，用于 PR 检查项。 -->

| 改动位置 | 必须同步检查 | 原因 |
| --- | --- | --- |
| <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> |
`,
      force,
    ),
  );

  // ── api-overview ────────────────────────────────────────────────────────
  const routeTable = table(
    routes.map((r) => [
      r.method,
      `\`${r.fullPath || r.path}\``,
      `\`${r.file}:${r.line}\``,
      "<!-- AI-FILL: 鉴权要求 -->",
      "<!-- AI-FILL: 请求体/参数 -->",
    ]),
    ["Method", "Path", "定义位置", "鉴权", "请求契约"],
  );

  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/api-overview.md`,
      `${header("API 契约", facts)}
> 本表由扫描器从装饰器/注册行提取，**路径与行号可信**。请求/响应字段必须由分析者从 schema 与处理函数中读取后填写。

## 路由总览（${routes.length} 条）

${routeTable || "<!-- AI-FILL: 未识别到路由 -->"}

## 路由挂载关系

${table(
  (facts.routerMounts || []).map((m) => [`\`${m.file}:${m.line}\``, `\`${m.router}\``, m.prefix || "(无前缀)"]),
  ["位置", "被挂载对象", "前缀"],
)}

<!-- AI-FILL: 说明是否存在统一前缀（如 /api/v1）来自配置而非代码字面量，并给出配置键名。 -->

## 请求/响应契约

<!-- AI-FILL: 按下面的格式，为**每个有请求体或响应模型的接口**补一段。字段名必须与代码一致。 -->

### <!-- METHOD /path -->

- 定义：\`<!-- file:line -->\`
- 鉴权：<!-- 需要 token / 公开 -->
- 请求 schema：\`<!-- ClassName -->\`（\`<!-- file -->\`）
  | 字段 | 类型 | 必填 | 说明 |
  | --- | --- | --- | --- |
- 响应 schema：\`<!-- ClassName -->\`
- 错误码：<!-- 4xx/5xx 的真实来源 -->
- 副作用：<!-- 写库、外部调用、异步任务 -->

## 契约变更规则

<!-- AI-FILL: 说明修改接口时必须同步更新的前端类型/调用方/文档位置。 -->

## 待确认

${routes
  .filter((r) => r.pathUnresolved)
  .map((r) => `- [ ] \`${r.method} ${r.path}\` 的前缀来自运行时配置，完整 URL 待确认`)
  .join("\n") || "- 无"}
`,
      force,
    ),
  );

  // ── database-overview ───────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/database-overview.md`,
      `${header("数据模型概览", facts)}
## 持久化表（${tables.length}）

${table(
  tables.map((t) => [`\`${t.name}\``, t.table ? `\`${t.table}\`` : "(未声明 __tablename__)", `\`${t.file}:${t.line}\``, t.kind]),
  ["模型类", "表名", "定义位置", "ORM"],
)}

### 字段与关系

<!-- AI-FILL: 为每张表列出主键、外键、唯一约束、索引、JSON 列，并说明业务含义。必须读代码，不能按命名猜。 -->

#### <!-- TableName -->

- 定义：\`<!-- file:line -->\`
- 主键：<!-- -->
- 外键：<!-- 指向哪张表，删除行为 -->
- 索引/唯一约束：<!-- -->
- 业务含义：<!-- -->

## 迁移

| 目的 | 命令 | 依据 |
| --- | --- | --- |
| <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> |

<!-- AI-FILL: 说明迁移目录、命名规则、是否自动生成、回滚策略。列出当前 head 迁移文件。 -->

## 数据流向

<!-- AI-FILL: 说明哪些接口会写哪些表，是否存在异步写入/事务边界问题。 -->

## Schema/DTO（${schemas.length}，非持久化）

> 这些是请求/响应/图状态等类型，**不是数据库表**，不要混入迁移。

${table(
  schemas.slice(0, 40).map((s) => [`\`${s.name}\``, s.kind, `\`${s.file}:${s.line}\``]),
  ["类型", "种类", "定义位置"],
)}

## 待确认

${tables
  .filter((t) => !t.table)
  .map((t) => `- [ ] \`${t.name}\` 未声明表名，实际表名待确认（可能在迁移文件中定义）`)
  .join("\n") || "- 无"}
`,
      force,
    ),
  );

  // ── business flows ──────────────────────────────────────────────────────
  const flowsDir = `${DOCS_DIR}/business-flows`;
  results.push(
    writeDoc(
      root,
      `${flowsDir}/README.md`,
      `${header("业务流程索引", facts)}
> 一个业务流程 = 一次有业务意义的端到端调用，跨多个模块。不要把单个接口当流程。

## 流程清单

${table(
  [["<!-- AI-FILL: flow-name -->", "<!-- AI-FILL: 一句话 -->", "<!-- AI-FILL: 触发入口 -->", "<!-- AI-FILL: 涉及模块 -->"]],
  ["流程", "说明", "入口", "涉及模块"],
)}

## 撰写模板

新建 \`.ai-team/templates/business-flow.md\` 的副本为 \`business-flows/<flow-name>.md\`，必须包含：

1. 触发条件与前置状态
2. 分步调用链（文件:函数）
3. 状态变更（DB/缓存/外部系统）
4. 失败与回滚行为
5. 可观测点（日志事件名、指标）
6. 待确认项
`,
      force,
    ),
  );

  // ── ADR ─────────────────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/adr/README.md`,
      `${header("架构决策记录（ADR）", facts)}
## 什么时候写 ADR

- 引入或替换一个关键依赖
- 改变模块边界或分层规则
- 选择一种数据模型/存储方案
- 明确"我们决定不做某件事"及其原因

## 索引

| 编号 | 标题 | 状态 | 日期 |
| --- | --- | --- | --- |
| 0001 | <!-- AI-FILL: 从现有代码中反推出的第一个决策 --> | 已接受 | ${DATE} |

## 模板

见 \`.ai-team/templates/adr.md\`。ADR 一旦接受不修改内容，变更用新 ADR 取代。
`,
      force,
    ),
  );

  // ── known issues ────────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/known-issues.md`,
      `${header("已知问题与风险", facts)}
> 只记录**已确认**的问题与**有代码依据**的风险。传闻不要写进来。

## 扫描器提示的风险（需人工确认）

${facts.risks.map((r) => `- [ ] ${r}`).join("\n") || "- 无"}

## 已确认的缺陷模式

| 编号 | 现象 | 根因 | 证据 | 规避方式 |
| --- | --- | --- | --- | --- |
| <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> | \`<!-- file:line -->\` | <!-- AI-FILL --> |

## 技术债

| 位置 | 问题 | 影响 | 建议 |
| --- | --- | --- | --- |
| <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> |

## 排障速查

<!-- AI-FILL: 按"症状 → 排查命令 → 常见原因"组织，命令必须是本项目真实可用的。 -->
`,
      force,
    ),
  );

  // ── coverage ────────────────────────────────────────────────────────────
  results.push(
    writeDoc(
      root,
      `${DOCS_DIR}/coverage.md`,
      `${header("知识覆盖率与待确认清单", facts)}
## 覆盖率（机器可算部分）

> 下表由 \`ai-team/bin/verify.mjs\` 每次运行时自动计算并回写，**请勿手工编辑该区段**。

<!-- VERIFY-STATS-BEGIN -->
\`\`\`json
{}
\`\`\`
<!-- VERIFY-STATS-END -->

## 待人工确认清单

> 每条都必须能指向一个具体问题，不要写"整体还需完善"。

| 编号 | 待确认内容 | 影响 | 确认方式 | 状态 |
| --- | --- | --- | --- | --- |
| <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> | <!-- AI-FILL --> | 待确认 |

${facts.risks.map((r) => `| <!-- id --> | ${r} | <!-- 影响 --> | <!-- 确认方式 --> | 待确认 |`).join("\n")}

## 验收记录

| 日期 | 执行人 | verify 结果 | 说明 |
| --- | --- | --- | --- |
| ${DATE} | <!-- AI-FILL --> | <!-- PASS/WARN/FAIL --> | 初始生成 |
`,
      force,
    ),
  );

  // ── facts mirror for humans ─────────────────────────────────────────────
  // (no mirror: .ai-team/facts.json is the single copy; duplicating it here
  //  creates two sources of truth that drift)

  const summary = results.map((r) => `  ${r.action === "written" ? "+" : "="} ${r.relPath}`).join("\n");
  console.log(`\nai-team init · ${facts.rootLabel}\n${summary}\n`);
  console.log("下一步：");
  console.log("  1. 让 AI 按 ai-team/skills/repo-wiki/SKILL.md 填写所有 <!-- AI-FILL --> 标记");
  console.log("  2. 运行 node ai-team/bin/verify.mjs 直到 PASS");
  console.log("  3. 人工抽审 API 契约与数据关系，然后在 docs/ai/coverage.md 记录验收\n");
  console.log(`INIT_OK docs=${results.filter((r) => r.action === "written").length}`);
}

main();
