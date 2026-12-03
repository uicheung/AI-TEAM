---
name: repo-wiki
description: 为任意仓库（新项目或老项目）建立可验收的项目级知识库 docs/ai：先由脚本采集不可编造的事实，再由 Agent 按证据填写模块职责、架构、API 契约、数据模型与业务流程，最后用脚本门禁校验。适用于 AI 初次接触项目、接手老项目、或知识库需要重建补全的场景。
argument-hint: [--root <repo-path>] [--scope <all|api|db|module>]
---

# RepoWiki：建立可验收的项目知识库

## 何时使用

- Agent 第一次接触这个仓库，需要"读懂项目"
- 接手老项目，缺文档或文档过期
- 知识库存在但 `verify` 不通过
- 需要给新同事 / 新 Agent 一份可信的入门材料

## 铁律（违反即失败）

1. **事实来自脚本，判断来自你。** 所有数量、路径、行号、表名、路由必须来自 `.ai-team/facts.json` 或你亲自读到的代码。
2. **每条结论必须带证据。** 格式：`[文件名](路径:行号)` 或 `path:line`。
3. **不允许按命名猜测。** "UserService 大概负责用户"是禁止的；必须读出它实际调了什么。
4. **无法确认就标「待确认」。** 写进对应文件的「待确认」段 + `docs/ai/coverage.md` 的清单。猜 = 错。
5. **只写现状，不写期望。** 「应该」「建议改成」不属于本知识库。
6. **不为一个文件重写整份文档。** 只更新受影响的部分。

## 执行步骤

### 步骤 1：采集事实

```bash
node ai-team/bin/scan.mjs
```

产出 `.ai-team/facts.json`。先完整读它，不要跳读。重点字段：

| 字段 | 你怎么用 |
| --- | --- |
| `languages`、`topLevelDirs`、`secondLevelDirs` | 填 `project-overview.md` 的结构表 |
| `manifests`、`nestedManifests` | 填技术栈与构建命令（`scripts` 里的命令才可用） |
| `routes[]` | 填 `api-overview.md` 表格，`fullPath` + `file:line` 直接抄 |
| `routerMounts[]` | 填挂载关系表；`prefix` 为空要标待确认 |
| `models.tables[]` | 填 `database-overview.md` 的持久化表 |
| `models.schemas[]` | 填同文件末尾的「非持久化 Schema」段 |
| `tests`、`ci.commands` | 填「如何运行」与门禁现状 |
| `entrypoints[]` | 填入口文件表（注意 `heuristic: true`） |
| `risks[]` | 逐条写进 `known-issues.md` 并标「待确认」 |

### 步骤 2：生成骨架（若 docs/ai 不存在）

```bash
node ai-team/bin/init.mjs
```

`init` 只写骨架，不写结论。每个待分析处留 `<!-- AI-FILL -->`。

### 步骤 3：按证据填写（核心工作）

按下面顺序写，因为后面的文档依赖前面的结论。

#### 3.1 `project-overview.md`
- 读入口文件，用 2-3 句说清项目**对外提供什么**。
- 从 `manifests` 挑 5-12 个真正影响架构的依赖，说明**在本项目中的作用**（不是通用介绍），每个给出证据文件。
- 「如何运行」只抄 `Makefile` / `package.json scripts` / CI 里出现过的命令。
- 配置项从 config 文件读，写变量名，**绝不写值**。

#### 3.2 `architecture.md`
- 先读入口与路由注册，画出真实的模块图（mermaid 节点名用真实目录/文件）。
- 选 2-3 个真实接口，逐行追调用链到存储/外部调用。
- 横切机制（鉴权/日志/错误/配置/缓存/观测）各给一个真实文件。
- 记录"不能随便动"的约束，以及违反的后果。

#### 3.3 `module-index.md`
- 只列**目录级**模块，不列每个文件。
- 每个模块：职责一句话 + 入口文件 + 依赖谁/被谁依赖。
- 写清模块边界规则（哪些可跨模块引用，哪些禁止）。

#### 3.4 `dependency-map.md`
- 包级依赖：数量 + 版本约束的坑（语言版本、锁定文件、类型 stub 路径）。
- 服务级依赖：不可用时的**真实行为**（抛错 / 降级 / 返回空），从代码里读。
- 「变更影响规则」表是给 PR 用的，必须具体到"改 X 检查 Y"。

#### 3.5 `api-overview.md`
- 直接把 `routes[]` 的表格搬过来（路径、`file:line` 照抄）。
- 为**每个有请求体或响应模型的接口**补契约段：schema 类名、字段表、错误码、副作用。
- 字段从 schema 文件读，不猜。
- 挂载前缀若来自配置（`settings.X`），写明配置键名并标待确认。

#### 3.6 `database-overview.md`
- 表来自 `models.tables[]`；字段逐个读模型定义。
- 主键、外键、索引、唯一约束、JSON 列必须准确；未声明 `ondelete` 的要写出来。
- 迁移链从迁移目录的 `down_revision` 走一遍，列出顺序。
- `models.schemas[]` 单独一段，明确"不是表"。

#### 3.7 `business-flows/<name>.md`
- 一个流程跨多模块、有业务意义（不是单个接口）。
- 必须写：触发条件、分步调用链（文件:函数）、状态变更、失败与回滚、可观测点、待确认。
- 失败行为要写清是"抛错"、"降级"还是"部分写入"。

#### 3.8 `known-issues.md` + `adr/`
- 已知问题必须有证据（`file:line`）才能写。
- ADR 从代码里**反推**已经做出的决策（为什么这样分层、为什么用这个方案），写清上下文/备选/后果。

#### 3.9 `coverage.md`
- 跑 `verify` 后把真实数字回填覆盖率表。
- 待确认清单逐条编号（C1、C2…），每条可被验证或被关闭。
- 验收记录一行一次。

### 步骤 4：跑门禁

```bash
node ai-team/bin/verify.mjs
```

必须 `VERIFY_OK`。失败项对照：

| 失败项 | 处理 |
| --- | --- |
| `file-exists` / `file-content` | 文件缺失或全是占位，补写 |
| `sections` | 缺章节，按 `REQUIRED_SECTIONS` 补 |
| `evidence` | 引用了不存在的路径 → 改成真实路径或删除该结论 |
| `link-targets` | Markdown 链接指向不存在文件 → 修链接或文件路径 |
| `api-coverage` | 有路由没写进 api-overview，补表行 |
| `db-coverage` | 有表没写进 database-overview，补段 |
| `module-dirs` | 模块索引用了 `` `dir/` `` 形式引用不存在的目录 |
| `ai-fill` | 还有 `<!-- AI-FILL -->` 槽没填 |
| `unknowns`（strict） | 「待确认」未闭环 |

### 步骤 5：交付给人工审核

不要声称"已完成"。输出交接：

```
阶段 1 初稿完成，verify 结果：PASS=x WARN=y FAIL=0
需要人工确认（共 n 项，见 docs/ai/coverage.md）：
- C1 ...（为什么无法自动确认）
- C2 ...
请重点抽审：模块职责 / 调用链真实性 / API 字段 / 数据关系
```

## 增量更新（项目已存在 docs/ai）

不要重跑 `init --force`。做法：

1. `git diff` 找出这次改动涉及的模块、接口、模型。
2. 只改对应文档的对应段落。
3. 重跑 `verify`；若 `facts.json` 超过 7 天先 `scan`。
4. 在 `coverage.md` 验收记录追加一行。

触发条件见 `docs/ai/README.md` 的维护表。

## 边界（不要做的事）

- ❌ 不修改业务代码、数据库、项目配置
- ❌ 不把 `repomix-output.xml` 之类的大 dump 当事实来源（它是快照，可能过期）
- ❌ 不把 README 的宣传语当架构说明
- ❌ 不在知识库里写 TODO 或重构计划
- ❌ 不为通过 `verify` 而删除真实的不确定性——「待确认」是有效产出

## 完成标准

- `node ai-team/bin/verify.mjs` 返回 `VERIFY_OK`
- `docs/ai/coverage.md` 的待确认清单已编号且每条有确认方式
- 人工抽审四个检查项（模块职责 / 调用关系 / API 契约 / 数据关系）后签字
- 交接说明已给出，未声称"完全准确"
