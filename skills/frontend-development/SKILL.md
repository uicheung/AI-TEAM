---
name: frontend-development
description: 按仓库既有约定实现前端改动：新增/修改页面、组件、请求封装与状态。要求先读同 feature 既有实现、复用共享组件、补齐类型与测试，并在完成后跑通前端门禁。
argument-hint: [改动描述或计划路径]
---

# 前端开发

## 前置条件

- 已有 `docs/ai/module-index.md` 的前端模块索引
- 已知前端门禁命令（通常 `pnpm typecheck` / `pnpm test` / `pnpm build`）

## 铁律

1. **先读同 feature 的既有页面**，照它的组织方式写（hook 放哪、组件怎么拆、样式怎么用）。
2. **不跨 feature import**：feature 之间共享的能力上提到共享层。
3. **请求只在服务层发**：组件里不直接调 HTTP 客户端。
4. **类型先定，再写实现**：接口字段以 `docs/ai/api-overview.md` 为准。
5. **零未使用导入**：`typecheck` 报未使用就修，不要抑制。
6. **门禁不通过不交付**。

## 执行流程

### 1. 定位既有模式

```bash
ls <repo>/src/features/<最近似 feature>/
```

读三样东西：
- 页面入口文件（看它怎么组装）
- 一个同类组件（看 props 设计与样式约定）
- 对应的请求封装（看错误处理与 loading 态）

### 2. 契约先行

若需要的接口字段不在 `docs/ai/api-overview.md`：

- 缺字段 → 走 `architecture-review` 确认后端契约，**不要前端猜字段**
- 缺接口 → 先确认后端已实现，再写前端

### 3. 实现

| 改动类型 | 落位 | 检查 |
| --- | --- | --- |
| 新页面 | `features/<name>/<name>-page.tsx` + 路由注册 | lazy 加载、错误边界、受保护路由 |
| 新组件 | 同 feature 的 `components/` | props 类型完整、无副作用 |
| 跨 feature 共享 | 共享组件目录 | 不依赖任何 feature |
| 请求 | 服务层 | 有错误映射与超时 |
| 全局状态 | stores | 只放真正全局的，页面局部用 useState |

### 4. 处理四态

每个异步入口必须覆盖：

| 态 | 要求 |
| --- | --- |
| loading | 有明确视觉反馈，不闪空白 |
| empty | 有引导文案，不是空白页 |
| error | 可重试或可返回，不是 console.error |
| success | 正常渲染 |

### 5. 自检

```bash
node ai-team/bin/gates.mjs --profile frontend
```

### 6. 更新知识

改了 feature 结构或请求契约，同步 `docs/ai/module-index.md` / `docs/ai/api-overview.md`，跑 `verify`。

## 交付内容

1. 改动文件清单
2. 四态处理说明（每个异步入口）
3. 契约来源（引用 `api-overview.md` 的哪一行）
4. 门禁输出
5. 未覆盖部分

## 禁止

- ❌ 组件内直接 fetch/ky
- ❌ 硬编码后端地址（用配置层）
- ❌ 跨 feature 相对路径 import
- ❌ 用 `any` 绕过类型检查
- ❌ 遗留未使用导入/变量

## 完成标准

- `typecheck` / `test` / `build` 全绿
- 四态齐全
- 契约字段与后端文档一致
- `docs/ai` 已同步
