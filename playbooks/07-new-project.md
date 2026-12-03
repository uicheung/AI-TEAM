# 在新项目启用 AI 团队（分客户端操作手册）

> 目标：把 `ai-team/` 搬到任意新项目，5 分钟内让 AI 能读懂项目、能跑门禁、能按岗位干活。
>
> 前置：本机有 **Node.js ≥ 18**（脚本全部是零依赖的 `.mjs`）。Python / Node 项目都支持，检测是自动的。

---

## 第 0 步：拿到套件

套件的唯一真相源是 `ai-team/` 目录。三种获取方式，选一个：

### 方式 A：从已完成的项目复制（最快，推荐）

```bash
# 在源项目根目录
node ai-team/bin/install.mjs --target <新项目路径> --register <客户端>
```

`--register` 可选值：

| 值 | 会写入的目标 | 适用客户端 |
| --- | --- | --- |
| `copilot` | `.github/skills/` + `.github/agents/` | VS Code Copilot（推荐） |
| `codebuddy` | `.codebuddy/skills/` | CodeBuddy |
| `cursor` | `.cursor/skills/` | Cursor |
| `qoder` | `.qoder/skills/` | Qoder |
| `codex` | `.agents/skills/` + `.agents/agents/` | OpenAI Codex |
| `claude` | `.claude/skills/` + `.claude/agents/` | Claude Code |
| `all` | 以上全部 | 团队多人用不同客户端 |
| （省略） | 不注册，只复制 `ai-team/` | 纯手工引用 |

> 多个客户端可以分开跑多次，互不覆盖。重复跑要加 `--force` 才会覆盖已存在文件。

### 方式 B：只复制目录

```bash
cp -r <源项目>/ai-team <新项目>/ai-team
```

之后手动注册：

```bash
cd <新项目>
node ai-team/bin/install.mjs --target . --register copilot
```

### 方式 C：作为团队模板仓库

```bash
git clone <你的 team-kit 仓库> /tmp/ai-team-kit
node /tmp/ai-team-kit/ai-team/bin/install.mjs --target . --register all
```

---

## 第 1 步：初始化项目知识库（阶段 1）

```bash
cd <新项目>
node ai-team/bin/bootstrap.mjs
```

它会做三件事：

1. `scan.mjs` → 生成 `.ai-team/facts.json`（真实的语言、依赖、路由、表、测试、CI）
2. `init.mjs` → 生成 `docs/ai/` 骨架（含 `<!-- AI-FILL -->` 待填槽）
3. 打印下一步该做什么

**不要跳过这步**。没有 `facts.json`，AI 只能靠猜；`verify.mjs` 也会拒绝验收。

---

## 第 2 步：让 AI 干活（按客户端）

### VS Code（Copilot）

1. 打开新项目文件夹，选 **Copilot** 会话
2. 输入 `/repo-wiki`，或直接说：

   > 按 `ai-team/skills/repo-wiki/SKILL.md` 执行阶段 1

3. 可用斜杠命令（技能已注册到 `.github/skills/`）：

   | 命令 | 作用 |
   | --- | --- |
   | `/repo-wiki` | 建立/更新项目知识库 |
   | `/requirement-analysis` | 拆需求 |
   | `/architecture-review` | 影响分析 |
   | `/backend-development` | 后端实现 |
   | `/frontend-development` | 前端实现 |
   | `/testing` | 测试设计与执行 |
   | `/code-review` | 独立审查 |
   | `/documentation` | 同步文档 |

4. 也可在 Agent 下拉框选择 5 个岗位：**Product Analyst / Architect / Developer / Test Engineer / Code Reviewer**

### CodeBuddy

1. 打开新项目，确认 `.codebuddy/skills/` 下有 8 个技能目录
2. 在对话中说：

   > 读 `.codebuddy/skills/repo-wiki/SKILL.md`，按里面的步骤为这个项目建立 docs/ai 知识库，直到 `node ai-team/bin/verify.mjs` 通过

3. 其它技能同样按 `.codebuddy/skills/<name>/SKILL.md` 引用

> CodeBuddy 没有 agents 目录，岗位定义请直接引用 `ai-team/agents/<role>.agent.md` 作为提示前缀，例如：
> 「以 `ai-team/agents/code-reviewer.agent.md` 的角色审查这个 diff」

### Cursor / Qoder

同 CodeBuddy，引用 `.cursor/skills/` 或 `.qoder/skills/`。

### Codex / Claude Code

技能注册到 `.agents/skills/` 或 `.claude/skills/`，agent 定义同时写入对应 `agents/` 目录，可直接用客户端原生的 agent 选择机制。

### 通用兜底（任何客户端都能用）

把 `ai-team/skills/<name>/SKILL.md` 的内容贴进对话，或说：

> 读 `ai-team/skills/code-review/SKILL.md` 并严格按它执行

---

## 第 3 步：验收（不可跳过）

```bash
node ai-team/bin/verify.mjs
```

必须看到 `VERIFY_OK`。它检查 29 项，核心是：

| 检查 | 含义 |
| --- | --- |
| `evidence` | 文档里每个文件路径真实存在（防编造） |
| `link-targets` | 每个 Markdown 链接可达 |
| `ai-fill` | 没有未填的 `<!-- AI-FILL -->` 槽 |
| `api-coverage` / `db-coverage` | 扫描到的路由/表都写进文档 |
| `module-dirs` | 模块索引引用的目录都存在 |
| `skill-sync` | 已注册技能副本与 `ai-team/skills/` 一致 |

失败项对照处理见 `ai-team/skills/repo-wiki/SKILL.md` 的「步骤 4」表格。

---

## 第 4 步：跑门禁

```bash
node ai-team/bin/gates.mjs --list   # 先看会跑什么
node ai-team/bin/gates.mjs          # 真跑
```

`--list` 的输出示例（一个 Python + Node 混合项目）：

```
检测到的技术栈：python(pyproject.toml · uv run), node(app-web/package.json · pnpm), make(30 targets)
RUN  format     uv run ruff format --check .
RUN  lint       uv run ruff check .
RUN  typecheck  pnpm run typecheck (cwd: app-web)
RUN  typecheck  uv run pyright
RUN  test       pnpm run test (cwd: app-web)
RUN  test       uv run pytest -q
RUN  build      pnpm run build (cwd: app-web)
```

### 它怎么发现命令

| 生态 | 识别依据 | 支持的变体 |
| --- | --- | --- |
| Python | `pyproject.toml` / `requirements.txt` / `setup.py` | uv / poetry / pdm / `.venv` / 系统 python；ruff、flake8、pyright、mypy、black、pytest |
| Node | 就近的 `package.json`（支持 monorepo 子目录） | pnpm / yarn / npm / bun；脚本别名 `typecheck`/`type-check`/`tsc`、`test`/`vitest`/`jest` 等 |
| Go | `go.mod` | `go vet` / `go test` / `go build` |
| Rust | `Cargo.toml` | `clippy` / `cargo check` / `cargo test` / `cargo build` |
| Makefile | 同名的 target | 仅当上面都没命中时兜底 |

**关键规则**：

- 项目没声明的检查 = `SKIP`，**不会**算作通过
- 如果一个都没跑起来，会打印显著警告——此时门禁没有保护作用
- 混合项目**两个生态都会跑**（不会因为找到 Node 就跳过 Python）

### 想自定义

在 `ai-team/bin/gates.mjs` 顶部的 `NODE_SCRIPT_ALIASES` 加脚本别名即可，无需改逻辑。

---

## 第 5 步：接进 CI（阶段 3）

在 CI 加两个 job。GitHub Actions 示例：

```yaml
  gates:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # 按需装 runtime：setup-node / setup-uv ...
      - run: node ai-team/bin/gates.mjs --ci

  knowledge:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
      - run: node ai-team/bin/verify.mjs --ci
```

`--ci` 的含义：任何 FAIL 非零退出，WARN 会打印但不阻断（有些 WARN 是项目本身没有该能力，例如没有数据库就没有表）。需要连 WARN 一起阻断时用 `verify.mjs --strict`。

---

## 第 6 步：按流水线干活（阶段 4-5）

| 任务类型 | 流水线 | 第一句该说什么 |
| --- | --- | --- |
| 新功能 | `ai-team/pipelines/A-feature.md` | 「按 A 流水线，先做产品分析」 |
| Bug | `ai-team/pipelines/B-bugfix.md` | 「按 B 流水线，先复现这个 bug」 |
| 重构 | `ai-team/pipelines/C-refactor.md` | 「按 C 流水线，先建行为基线」 |

岗位文件在 `ai-team/agents/`，技能在 `ai-team/skills/`，两者都已在仓库里，跨客户端可复用。

---

## 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `verify.mjs` 报「facts.json 缺失」 | `.ai-team/` 被 gitignore | 正常，会自动重跑 scan；也可手动 `node ai-team/bin/scan.mjs` |
| `gates.mjs` 全部 SKIP | 新项目还没配 lint/test 脚本 | 补 `package.json` scripts 或 pyproject 工具配置；或用 `--list` 确认 |
| 技能在客户端看不到 | 未注册或注册到别的目录 | 重跑 `install.mjs --register <你的客户端> --force` |
| `verify.mjs` 报 `skill-sync` WARN | 改了 `ai-team/skills/` 但没同步副本 | 重跑 `install.mjs --register <客户端> --force` |
| 想改技能内容 | 直接改 `.github/skills/` | ❌ 会漂移。必须改 `ai-team/skills/`，再同步 |
| Windows 上路径带空格 | 脚本已处理引号 | 无需特殊处理 |

---

## 一句话总结

```bash
node ai-team/bin/install.mjs --target <新项目> --register copilot
cd <新项目>
node ai-team/bin/bootstrap.mjs
# 对话里：按 ai-team/skills/repo-wiki/SKILL.md 执行阶段 1
node ai-team/bin/verify.mjs
node ai-team/bin/gates.mjs
```
