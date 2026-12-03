# 阶段 2：建立专业 Skill 团队

> 产出：8 个可复用技能 + 技能登记卡。
> 关键：**共享的是经过验证的技能，不是技能集合。**

## 要哪些技能

| 技能 | 用途 | 优先级 | 文件 |
| --- | --- | --- | --- |
| RepoWiki | 项目理解 | P0 | `skills/repo-wiki/SKILL.md` |
| Requirement Analysis | 需求拆解 | P0 | `skills/requirement-analysis/SKILL.md` |
| Architecture Review | 影响分析 | P0 | `skills/architecture-review/SKILL.md` |
| Backend Development | 后端实现 | P0 | `skills/backend-development/SKILL.md` |
| Frontend Development | 前端实现 | P0 | `skills/frontend-development/SKILL.md` |
| Testing | 测试设计与执行 | P0 | `skills/testing/SKILL.md` |
| Code Review | 独立审查 | P0 | `skills/code-review/SKILL.md` |
| Documentation | 知识同步 | P1 | `skills/documentation/SKILL.md` |

## 为什么先自研再找社区

社区技能质量参差不齐，且大多绑定特定技术栈。更高效的做法：

1. 先用本项目自研的 8 个技能跑通流程
2. 跑的过程中发现"某一环特别需要外部能力"（例如 Figma 设计稿转代码、Apifox 接口同步）
3. 那时再去找对应技能，并且有明确的验证场景

**先跑通再扩展，不要一上来收集几百个技能。**

## 引入社区技能的标准流程

```
社区搜索 → 安全检查 → 试运行 → 效果评价 → 团队审核 → 登记版本
```

### 安全检查清单（必做）

- [ ] 读完 `SKILL.md` 全文
- [ ] 读完全部附带脚本（`.sh` / `.mjs` / `.py`）
- [ ] 无网络外发（无 `curl` 上传、无 webhook）
- [ ] 无凭据读取（无 `~/.aws`、`~/.ssh`、`.env` 读取）
- [ ] 无 `curl | bash` 之类远程执行
- [ ] 无写入团队仓库之外路径的行为

### 试运行

用**一个真实任务**跑，记录：
- 输入是什么
- 输出质量如何
- 是否比现有技能更好
- 失败时的表现

### 登记

填 `skills/registry.md` 的一行：名称、来源、版本、负责人、场景、输入、输出、验收、状态。

**未登记的技能不得进入流水线。**

## 两级管理

| 层级 | 位置 | 用途 |
| --- | --- | --- |
| 个人技能 | `~/.copilot/skills/`、`~/.agents/skills/` | 个人试验、未验证 |
| 团队技能 | 项目内 `ai-team/skills/`（注册到 `.github/skills/` 或 `.agents/skills/`） | 已验证、版本化 |

个人技能要进团队，必须走完上面 6 步。

## 技能写作规范

一个合格技能必须包含：

| 部分 | 要求 |
| --- | --- |
| `name` | 与目录名一致，小写连字符 |
| `description` | 说清"做什么"+"什么时候用" |
| 何时使用 | 具体场景，不是抽象能力 |
| 铁律 | 3-6 条，违反即失败 |
| 执行流程 | 带命令的步骤 |
| 交付物 | 明确格式 |
| 禁止 | 显式列出反模式 |
| 完成标准 | 可判定 |

**反例**：「你是一个专业的架构师，请仔细分析」——这不是技能，是角色扮演。
**正例**：「对每个要改的符号执行 `rg` 找全部调用点，判定为定义/调用/测试/文档」——这是可执行步骤。

## 验收标准（进入阶段 3 的条件）

- [ ] 8 个技能都有登记卡，状态 ≥「已验证」
- [ ] 每个技能至少用真实任务跑过一次，结果记录在 `registry.md` 的「技能改造记录」
- [ ] 至少 2 名成员能用同一批技能得到一致质量的产出
- [ ] 无未登记技能进入流水线
