# AI-TEAM — 可移植的 AI 研发团队套件

> 一个可以搬到**任意新旧项目**的 AI 研发团队工具包：一条命令初始化，一个 Skill 驱动分析，一个脚本验收结果。
> 目标：拿到任何仓库，让 AI 一次读懂项目、能跑门禁、能按岗位干活——而不是每次重新喂上下文、或者凭空编造模块职责。

本仓库（`https://github.com/uicheung/AI-TEAM.git`）是这个套件的**唯一分发源**。新项目、新电脑都从这里安装一份出去。

---

## 这套工具解决什么

| 常见失败 | 对策 |
| --- | --- |
| AI 编造模块职责、接口字段 | `scan.mjs` 先生成不可编造的 `facts.json`；`verify.mjs` 校验文档里每个 `path:line` 真实存在 |
| 文档「看起来完整」但无法验收 | 骨架留 `<!-- AI-FILL -->` 槽；槽没填 = verify 失败 |
| 每个项目重写一遍提示词 | Skill 是通用流程，事实由脚本注入 |
| 知识库变成文档垃圾场 | 只有 10 个固定文件 + 明确的更新触发条件 |
| 无法证明阶段完成 | `verify.mjs` 输出 `VERIFY_OK / VERIFY_FAILED`，可进 CI |

---

## 一、新项目需要装什么

### 必装（硬依赖，1 分钟）

| 工具 | 要求 | 为什么 |
| --- | --- | --- |
| **Node.js** | **≥ 18** | 所有脚本都是零 npm 依赖的 `.mjs`，直接 `node xxx.mjs` 运行 |
| **git** | 任意新版本 | `scan.mjs` 用它采集仓库 branch / 最近提交；也需要在 git 仓库里工作 |

> 除此之外**不需要** npm install、不需要编译、不需要 Python 环境来跑套件本身。

### 按项目语言的门禁工具链（`gates.mjs` 自动检测）

`gates.mjs` 会读目标项目的清单文件，**发现了才跑、没声明就 SKIP（不算通过）**。缺哪样补哪样：

| 项目生态 | 需要的工具链 |
| --- | --- |
| Python | `uv`（或 poetry / pdm）+ `ruff` + `pyright`/`mypy` + `pytest` |
| Node / 前端 | `pnpm`（或 yarn / npm / bun）+ 项目 `package.json` 里的 lint / typecheck / test 脚本 |
| Go | `go` 工具链（`go vet` / `go test` / `go build`） |
| Rust | `cargo`（`clippy` / `cargo check` / `cargo test`） |

### AI 客户端（可选，决定 `--register` 参数）

要把 8 个技能 / 5 个岗位注册进你的 AI 客户端，才装对应客户端：

| 客户端 | `--register` 值 | 注册位置 |
| --- | --- | --- |
| VS Code Copilot | `copilot` | `.github/skills/` + `.github/agents/` |
| CodeBuddy | `codebuddy` | `.codebuddy/skills/` |
| Cursor | `cursor` | `.cursor/skills/` |
| Qoder | `qoder` | `.qoder/skills/` |
| OpenAI Codex | `codex` | `.agents/skills/` + `.agents/agents/` |
| Claude Code | `claude` | `.claude/skills/` + `.claude/agents/` |
| 全都要 | `all` | 以上全部 |

> 不装客户端也能用：技能只是 `.md` 提示词，直接让 AI 「读 `ai-team/skills/<name>/SKILL.md` 执行」即可。

### 可选增强（流程编排，非本套件本体）

完整的 AI 团队工作流可叠加三套外部工具：**ECC**（项目 `.codebuddy/`，规则常驻 + `/` 命令）、**SuperPowers**（定流程 + 调试/测试技能）、**MetaSwarm**（多智能体协作）。本套件只负责「知识库 + 门禁」，这三套负责「流程编排」，互不依赖。

三套安装方法（互不依赖，按需选装）：

**① ECC（Everything Claude Code）** — 项目级规则 + `/` 命令 + 子 Agent

```bash
# CodeBuddy：克隆后走统一安装脚本，装进当前项目的 .codebuddy/
git clone https://github.com/dnaluxury21/everything-claude-code.git
cd everything-claude-code
node scripts/install-apply.js --target codebuddy --profile full      # 完整安装
# node scripts/install-apply.js --target codebuddy --profile developer  # 精简
# node scripts/install-apply.js --target codebuddy --profile full --dry-run  # 先预览
```

```text
# Claude Code：两条插件命令
/plugin marketplace add https://github.com/affaan-m/ECC
/plugin install ecc@ecc
```

**② SuperPowers** — 定流程（brainstorm → 计划 → TDD → 评审）+ 调试/测试技能

```text
# Claude Code
/plugin marketplace add obra/superpowers-marketplace
/plugin install superpowers@superpowers-marketplace
```

```text
# Codex / OpenCode：让客户端自行抓取官方安装说明
Fetch and follow https://raw.githubusercontent.com/obra/superpowers/refs/heads/main/.codex/INSTALL.md
```

**③ MetaSwarm** — 多智能体协作（GitHub issue → 合并 PR 全流程）

```bash
# Claude Code
claude plugin marketplace add dsifry/metaswarm-marketplace
claude plugin install metaswarm@metaswarm-marketplace
# 装完在项目里运行
/metaswarm:setup
```

```bash
# 或一次性初始化（会引导选择平台）
npx metaswarm init
```

> tip：三套均面向 Claude Code 原生插件体系；CodeBuddy 侧 SuperPowers 技能已随 `.codebuddy/skills/` 提供，MetaSwarm 亦有 `metaswarm-marketplace` 可加载，ECC 走上面的 `install-apply.js --target codebuddy` 脚本。

---

## 二、拷贝哪些内容进去

### 要拷的

**整个仓库目录**（含 `bin/` 脚本、`skills/` 技能、`agents/` 岗位、`pipelines/` 流水线、`playbooks/` 手册、`templates/` 模板）。

推荐用 `install.mjs` 一步到位（见下），它会自动拷贝 + 注册。手动等价物是：

```bash
git clone https://github.com/uicheung/AI-TEAM.git
cp -r AI-TEAM <新项目>/ai-team
```

### 千万不要拷（否则会污染新项目）

| 不要拷 | 原因 |
| --- | --- |
| `.ai-team/`（`facts.json`） | 每个项目自己 `scan` 生成的临时事实，且已被 gitignore |
| `docs/ai/` | 每个项目自己的知识库，由 `bootstrap` 生成 |
| 源项目的 `Makefile` / `AGENTS.md` / `.codebuddy/` 等 | 项目特有，不属于套件 |

### 目标项目记得做一件事

在目标项目的 `.gitignore` 加一行（`install.mjs` **不会**自动做这一步）：

```gitignore
# ai-team generated facts (rebuilt by `node ai-team/bin/scan.mjs`)
.ai-team/
```

---

## 三、30 秒上手（装到一个新项目）

```bash
git clone https://github.com/uicheung/AI-TEAM.git
cd AI-TEAM

node bin/install.mjs --target <新项目路径> --register codebuddy

cd <新项目路径>
node ai-team/bin/bootstrap.mjs
node ai-team/bin/verify.mjs
node ai-team/bin/gates.mjs
```

然后把下面这句作为任务交给你的 AI（CodeBuddy 里直接说）：

```text
按 ai-team/skills/repo-wiki/SKILL.md 执行阶段 1，
读 .ai-team/facts.json，填完 docs/ai 所有 <!-- AI-FILL --> 槽，
每条结论带 file:line 证据，直到 node ai-team/bin/verify.mjs 输出 VERIFY_OK
```

> 注意：`verify.mjs` 是验收门禁。如果 `docs/ai` 中仍有 `<!-- AI-FILL -->`，先让 AI 完成阶段 1，再重新运行 `node ai-team/bin/verify.mjs`。

---

## 四、命令参考

| 命令 | 作用 | 退出码 |
| --- | --- | --- |
| `node bin/install.mjs --target <path> --register <客户端>` | 从 AI-TEAM 仓库安装到目标项目 | 0 |
| `node ai-team/bin/bootstrap.mjs` | 一键：scan → init → 打印下一步 | 0 |
| `node ai-team/bin/scan.mjs --root <path>` | 只采集事实到 `.ai-team/facts.json` | 0 |
| `node ai-team/bin/init.mjs --force` | 重新生成 `docs/ai` 骨架（不覆盖已填内容） | 0 |
| `node ai-team/bin/verify.mjs` | 知识库门禁：路径真实、槽已填、路由/表全覆盖 | 0/1 |
| `node ai-team/bin/verify.mjs --strict` | 连「待确认」也不允许（最终态） | 0/1 |
| `node ai-team/bin/verify.mjs --accept-unknowns` | 人工确认后接受「待确认」水位上升 | 0/1 |
| `node ai-team/bin/gates.mjs` | 代码门禁：自动识别技术栈跑全套检查 | 0/1 |

---

## 五、目录结构

```
ai-team/
├── bin/
│   ├── bootstrap.mjs        # scan → init → 打印下一步
│   ├── scan.mjs             # 事实采集（语言/清单/路由/表/测试/CI/风险）
│   ├── init.mjs             # 生成 docs/ai 骨架（含 <!-- AI-FILL --> 槽）
│   ├── verify.mjs           # 阶段 1 验收门禁（29 项，含覆盖率快照与待确认水位）
│   ├── install.mjs          # 安装到目标项目（复制 + 注册 skills/agents）
│   ├── gates.mjs            # 质量门禁执行器（lint/typecheck/test/build）
│   └── lib/walk.mjs         # 共享文件遍历 / 参数解析
├── skills/                  # 8 个岗位技能（可注册进客户端）
├── agents/                  # 5 个 AI 岗位定义
├── pipelines/               # 3 条研发流水线（新需求 / Bug / 重构）
├── playbooks/               # 六阶段建设路线与验收表 + 换项目手册
├── templates/               # ADR / 业务流 / PR 知识检查模板
└── README.md                # 本文件
```

---

## 六、六阶段对应位置

| 阶段 | 交付物 | 位置 |
| --- | --- | --- |
| 1 知识基础设施 | 事实采集 + 骨架 + 验收 | `bin/scan.mjs`、`bin/init.mjs`、`bin/verify.mjs`、`skills/repo-wiki/` |
| 2 专业技能库 | 8 个技能 + 登记卡 | `skills/`、`skills/registry.md` |
| 3 门禁工程 | 门禁脚本 + CI 片段 | `bin/gates.mjs`、`playbooks/03-harness.md` |
| 4 AI 虚拟岗位 | 5 个岗位定义 | `agents/` |
| 5 研发流水线 | 3 条流水线 | `pipelines/` |
| 6 团队运行 | 验收表 + 复盘模板 | `playbooks/06-acceptance.md` |

---

## 七、进阶阅读

- **换项目 / 新客户端的完整手册**（含 CI 接入、按客户端的分步操作、常见问题）：[playbooks/07-new-project.md](./playbooks/07-new-project.md)
- 六阶段目标与验收：[playbooks/00-roadmap.md](./playbooks/00-roadmap.md)
- 技能登记卡：[skills/registry.md](./skills/registry.md)

---

## 一句话总结

```bash
git clone https://github.com/uicheung/AI-TEAM.git
cd AI-TEAM

node bin/install.mjs --target <新项目路径> --register codebuddy

cd <新项目路径>
node ai-team/bin/bootstrap.mjs
node ai-team/bin/verify.mjs
node ai-team/bin/gates.mjs
```

> **代码即事实**：文档与代码冲突时以代码为准并立即修文档；**无证据不写结论**：每条结论必须有 `path:line`；**门禁不通过不交付**。