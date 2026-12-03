# 团队技能登记卡

> 每个纳入团队共享的技能都必须有一行。未登记的技能不得进入流水线。
> 状态含义：`候选` → `已验证` → `已上线`；`停用` 需写原因。

| 名称 | 来源 | 版本 | 负责人 | 使用场景 | 输入 | 输出 | 验收 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [repo-wiki](../skills/repo-wiki/SKILL.md) | ai-team 自研 | 1.0.0 | 架构 | 初次接触项目 / 老项目接手 | 仓库路径 | `docs/ai/*` + `VERIFY_OK` | `verify.mjs` 全 PASS + 人工抽审 4 项 | 已上线 |
| [requirement-analysis](../skills/requirement-analysis/SKILL.md) | ai-team 自研 | 1.0.0 | 产品 | 需求进入开发前 | 需求描述/文档 | 字段/状态/操作/验收/待确认 | 阻塞级待确认项数量明确 | 已验证 |
| [architecture-review](../skills/architecture-review/SKILL.md) | ai-team 自研 | 1.0.0 | 架构 | 开发前技术评估 | 需求/改动描述 | 影响清单 + 方案对比 | 影响项均有 `path:line` | 已验证 |
| [backend-development](../skills/backend-development/SKILL.md) | ai-team 自研 | 1.0.0 | 后端 | 后端实现 | 已批准方案 | 代码 + 测试 + 门禁输出 | `gates.mjs --profile backend` 全绿 | 已验证 |
| [frontend-development](../skills/frontend-development/SKILL.md) | ai-team 自研 | 1.0.0 | 前端 | 前端实现 | 已确认契约 | 代码 + 四态处理 + 门禁输出 | `gates.mjs --profile frontend` 全绿 | 已验证 |
| [testing](../skills/testing/SKILL.md) | ai-team 自研 | 1.0.0 | 测试 | 开发完成后验证 | diff/改动描述 | 测试点清单 + 用例 + 报告 | 用例能因实现错误而失败 | 已验证 |
| [code-review](../skills/code-review/SKILL.md) | ai-team 自研 | 1.0.0 | 审查 | 合并前独立审查 | diff/分支/PR | 分级问题清单 | 每项有位置+影响+建议 | 已验证 |
| [documentation](../skills/documentation/SKILL.md) | ai-team 自研 | 1.0.0 | 文档 | 代码变更后同步知识 | 改动路径 | 更新的 `docs/ai` | `verify.mjs` 通过 | 已验证 |

## 引入社区技能时的检查清单

在把外部技能加进上表之前，逐项确认：

- [ ] 来源仓库可信，有维护者与版本
- [ ] 读完 `SKILL.md` 与全部附带脚本，无网络外发、无凭据读取
- [ ] 不含 `curl | bash` 之类的远程执行
- [ ] 与本地约定冲突处已改写
- [ ] 用真实任务试跑过一次，并记录了输入输出
- [ ] 已在上表登记（来源、版本、负责人、验收方式）

> 未通过以上任一项的技能只能放个人目录，不得提交到团队仓库。

## 技能改造记录

| 日期 | 技能 | 改动 | 原因 | 结果 |
| --- | --- | --- | --- | --- |
| 2026-11-26 | 全部 8 个 | 初始建立 | 阶段 2 交付 | 待真实任务验证 |
