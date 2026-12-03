# 知识检查（PR 必填）

> 这个改动是否让项目知识过期？逐项勾选，不适用的写「不适用」并说明原因。

## 触发检查

- [ ] 新增/删除/重命名了目录或模块 → 已更新 `docs/ai/module-index.md`
- [ ] 新增/修改了接口或字段 → 已更新 `docs/ai/api-overview.md`
- [ ] 修改了数据模型或迁移 → 已更新 `docs/ai/database-overview.md`
- [ ] 新增了跨模块流程 → 已新增/更新 `docs/ai/business-flows/<name>.md`
- [ ] 出现了新的架构决策 → 已新增 `docs/ai/adr/NNNN-<topic>.md` 并更新索引
- [ ] 确认了新的缺陷/风险 → 已更新 `docs/ai/known-issues.md`
- [ ] 以上都不适用（纯样式/纯文案/纯测试） → 说明：______

## 门禁

- [ ] `node ai-team/bin/gates.mjs` 通过（贴结果）
- [ ] `node ai-team/bin/verify.mjs` 通过（若改了 `docs/ai`）

## 影响面

- 受影响的模块：______
- 受影响的接口/调用方：______
- 是否需要迁移：是 / 否
- 回滚方式：______

## 交付物

- [ ] 代码
- [ ] 测试（新增/修改的用例）
- [ ] 门禁输出
- [ ] 知识更新（或明确不适用）

---

<details>
<summary>审查员填写</summary>

- 结论：APPROVE / REQUEST CHANGES
- P0/P1 数量：___
- 未能验证的部分：______

</details>
