# 阶段 3：建立 Harness 工程

> 产出：团队统一的 Agent 执行规范 = 规则 + 技能 + 门禁 + 权限。
> 关键：**能确定性验证的交给工具，不要依赖 AI 自觉。**

## 四层结构

```
┌─ 规则 Rules ──────────── 项目约定（AGENTS.md / 前端约定）
├─ 技能 Skills ─────────── 怎么做（ai-team/skills/）
├─ 门禁 Gates ──────────── 做完了没有（ai-team/bin/gates.mjs + CI）
└─ 权限 Permissions ────── 危险操作需人工（合并/发布/改线上数据）
```

## 1. 规则层

`AGENTS.md` 只写**长期有效的约束**，不写完整流程：

| 写进 AGENTS.md | 不写进 |
| --- | --- |
| 技术栈与版本约束 | 具体开发步骤（在技能里） |
| 目录与模块约束 | 某次需求的细节 |
| 编码规范（日志/错误/异步） | 长教程 |
| 依赖使用规范 | 框架通用知识 |
| 门禁命令 | |
| 提交规范 | |
| 完成标准 | |

在 `AGENTS.md` 顶部加入套件索引，让任何 Agent 一进来就知道去哪找：

```markdown
## AI 研发团队套件
- 知识库：`docs/ai/README.md`（先读这个）
- 技能：`ai-team/skills/`
- 岗位：`ai-team/agents/`
- 流水线：`ai-team/pipelines/`
- 门禁：`node ai-team/bin/gates.mjs`、`node ai-team/bin/verify.mjs`
```

## 2. 门禁层

### 本地门禁

```bash
node ai-team/bin/gates.mjs --profile backend    # 格式化/lint/类型/测试
node ai-team/bin/gates.mjs --profile frontend   # 类型/测试/构建
node ai-team/bin/gates.mjs --profile all        # 全部
node ai-team/bin/verify.mjs                     # 知识库完整性
```

### CI 门禁

在 CI 中加两步（示例，按项目实际命令调整）：

```yaml
- name: Knowledge gate
  run: node ai-team/bin/verify.mjs --ci

- name: Quality gates
  run: node ai-team/bin/gates.mjs --profile all --ci
```

**设计要求**：`--ci` 模式下任何 FAIL 立即非零退出。

### 必须固化的规则

| 规则 | 实现方式 |
| --- | --- |
| 改代码必须跑对应测试 | `gates.mjs` + CI |
| 改接口必须检查调用方 | PR 模板 + 审查技能 |
| 改数据库必须检查迁移 | PR 模板 + 审查技能 |
| 核心模块改动需独立 Review | 流水线 A 门禁 5 |
| 测试失败不得报告完成 | `gates.mjs` 非零退出 |

## 3. 权限层（危险操作需人工）

| 操作 | 授权方式 |
| --- | --- |
| 合并 PR | 人工 |
| 发布 / 部署 | 人工 |
| 改线上数据 | 人工 + 双人确认 |
| 删除迁移 / 删除表 | 人工 + 备份确认 |
| 改 CI 配置 | 人工 |
| 安装 MCP（有写权限） | 人工审查来源与权限 |

不要把这些做成"Agent 可以自己决定"。

## 4. MCP 接入顺序

**不要一次接十个。** 按流水线真正需要排序：

| 顺序 | MCP | 何时接 |
| --- | --- | --- |
| 1 | GitHub / GitLab | 第一批（读 PR、读 diff、读 CI） |
| 2 | 需求系统（Jira/禅道/云效） | 第一批（读需求与 bug） |
| 3 | Figma | 有设计稿交付时 |
| 4 | 数据库（只读） | 需要核对线上数据时 |
| 5 | 文档系统 | 有外部规范库时 |

安全要求：
- 写权限 MCP 必须单独授权
- 接之前读源码，确认无越权访问
- 优先只读账号

## 验收标准（进入阶段 4 的条件）

- [ ] `AGENTS.md` 含套件索引，且内容只写长期约束
- [ ] `gates.mjs` 在本地与 CI 均可运行
- [ ] `verify.mjs --ci` 已进 CI，失败会阻断合并
- [ ] PR 模板含知识检查项
- [ ] 危险操作清单已明确，且无人可绕过
- [ ] 至少一个 MCP 已接入（如 GitHub），且权限为只读
