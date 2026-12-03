# 阶段 1：建立知识基础设施

> 产出：`docs/ai/` 可验收的项目知识库。
> 关键：**先有不可编造的事实，再有需要证据的结论，最后有机器门禁。**

## 交付物

| 交付物 | 位置 | 状态如何判定 |
| --- | --- | --- |
| 事实文件 | `.ai-team/facts.json` | `scan.mjs` 生成 |
| 知识库骨架 | `docs/ai/` | `init.mjs` 生成 |
| 填好的知识库 | `docs/ai/*` | `verify.mjs` 通过 `ai-fill` 检查 |
| 覆盖率与待确认清单 | `docs/ai/coverage.md` | 人工审核后更新 |
| 验收记录 | `docs/ai/coverage.md` | 每次变更追加一行 |

## 三步走

### 第一步：机器采集（无需 AI）

```bash
node ai-team/bin/bootstrap.mjs
```

产出：
- `.ai-team/facts.json`：语言、依赖、路由、表、测试、CI、入口、风险
- `docs/ai/*`：带 `<!-- AI-FILL -->` 槽的骨架

### 第二步：AI 填空（核心）

把 `ai-team/skills/repo-wiki/SKILL.md` 交给 Agent。它的约束是：
- 只用 `facts.json` 与真实代码作为事实
- 每条结论带 `path:line`
- 无法确认的标「待确认」

### 第三步：人审核 + 机器验收

```bash
node ai-team/bin/verify.mjs
```

必须 `VERIFY_OK`。然后人工抽审四项：

| 检查项 | 你要确认什么 |
| --- | --- |
| 模块职责 | 每个目录的职责描述是否真的理解 |
| 调用关系 | 流程图中的调用是真实调用，不是命名推断 |
| API 契约 | 请求/响应字段与 schema 一致 |
| 数据关系 | 外键与业务含义正确 |

**审核不通过就回退到第二步。** 机器门禁只能证明"没有编造路径"，不能证明"判断是对的"。

## 为什么不用 Repomix 当唯一来源

`repomix-output.xml` 是整个仓库的快照，适合喂给 AI 理解全局，但它：
- 可能过期（下次 commit 就不同步）
- 无法给出精确的行号
- 无法区分 `table=True` 与普通 schema

`scan.mjs` 是**结构化事实**，`repomix` 是**上下文材料**。两者互补：
- 需要数量、路径、行号 → 用 `facts.json`
- 需要理解一段复杂逻辑 → 用 repomix 或直接读文件

## 知识更新机制

第一版通过后加入 Git。此后每次 PR 走 `ai-team/templates/pr-knowledge-check.md`：

| 触发 | 更新哪个文档 |
| --- | --- |
| 模块增删 | `module-index.md`、`architecture.md` |
| 接口变更 | `api-overview.md` |
| 模型变更 | `database-overview.md` |
| 新决策 | `adr/` |
| 新故障 | `known-issues.md` |

**不要每次改 CSS 都重生成整份 Wiki。**

## 验收标准（进入阶段 2 的条件）

- [ ] `verify.mjs` 返回 `VERIFY_OK`（无 FAIL）
- [ ] `coverage.md` 的待确认清单已编号，每条有确认方式
- [ ] 人工抽审四项已签字
- [ ] 至少一个非本人开发的 Agent 会话能仅凭 `docs/ai` 回答出"这个项目的 N 个模块分别做什么"
