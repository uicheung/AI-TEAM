---
name: documentation
description: 更新项目知识与技术文档：只改受影响段落，保持证据可追溯，并跑 verify 门禁。用于代码改动后同步 docs/ai、编写 ADR、更新契约说明。
argument-hint: [改动描述或 docs/ai 目标文件]
---

# 文档维护

## 何时使用

- 代码改完后需要同步 `docs/ai`
- 出现新的架构决策，要写 ADR
- 发现文档与代码不一致

## 铁律

1. **只更新受影响段落**，不重写整篇。
2. **每条新结论带证据**（`path:line` 或链接）。
3. **不删「待确认」来让 verify 通过**——要么确认后改写，要么保留。
4. **ADR 不改历史**：已接受的 ADR 不改内容，用新 ADR 取代。
5. **文档不写计划**：TODO/重构计划不属于 `docs/ai`。

## 触发对照表

| 改动 | 必须更新 |
| --- | --- |
| 新增/删除目录或模块 | `module-index.md`、`architecture.md` |
| 新增/修改接口 | `api-overview.md` |
| 修改模型/迁移 | `database-overview.md` |
| 新增跨模块流程 | `business-flows/` |
| 新增架构决策 | `adr/NNNN-*.md` + `adr/README.md` 索引 |
| 确认缺陷/风险 | `known-issues.md` |
| 以上任意 | `coverage.md` 验收记录 |

## 执行流程

### 1. 定位受影响范围

```bash
git --no-pager diff --name-only <base>...<head>
```

把文件路径映射到文档：

| 代码路径特征 | 对应文档 |
| --- | --- |
| `api/`、`routes/`、`controllers/` | `api-overview.md` |
| `models/`、`migrations/` | `database-overview.md` |
| `services/`、`core/` | `architecture.md`、`module-index.md` |
| 跨多层的编排 | `business-flows/` |

### 2. 改

- 表格行：增删行，不整表重排
- 段落：只改涉及的那段
- 新增流程：复制 `ai-team/templates/business-flow.md`
- 新增 ADR：复制 `ai-team/templates/adr.md`，编号顺延

### 3. 校验

```bash
node ai-team/bin/scan.mjs     # 事实变了才需要
node ai-team/bin/verify.mjs
```

### 4. 记录

在 `coverage.md` 追加一行验收记录：日期 / 执行人 / verify 结果 / 说明。

## 完成标准

- 受影响文档全部更新，未受影响的不动
- `verify` 通过
- 新结论均可追溯
- `coverage.md` 有本次记录
