---
doc_type: issue-fix-note
issue: 2026-09-19-admin-new-entry-400
status: fixed
severity: P0
tags: [admin, form, renderer]
---

# 后台新增条目一律 400：修复记录

## 修复

**改动 1 行**，位于 `src/components/admin/EntryForm.astro:30`：

```diff
-const fieldText = (name: string): string => asText(values[name]);
+const fieldText = (name: string): string => (name === 'kind' ? kind : asText(values[name]));
```

`kind` 是**由路由决定**的字段（`/admin/new/{kind}`、`/admin/edit/{kind}/{slug}` 都从 URL 拿），
`EntryForm` 早已通过 props 拿到它；但渲染隐藏字段时却去 `values`（词条当前值 / 上次提交回填值）里找，
新增页的 `values` 本来就是空的，于是渲染出 `value`（空），被 `src/admin/parseForm.ts:56` 的
`KINDS.includes('')` 拒绝。改为让 `kind` 认 prop 后，值不再依赖调用方是否播种 `values`。

同组件的 `_csrf`（`:92`）与 `intent`（`:93`）本就是按 prop 渲染的，本次改动让 `kind` 与它们一致。

其余 helper 未动：`fieldArray`（checkboxGroup）、`sourceLines`（sources）、`exampleQ` 辅助函数
对应的控件都不含 `kind`，无需改动。

### 配套的回归测试（真实 Astro 渲染，非纯函数替身）

新增 **`tests/admin/entry-form-render.test.ts`**：用 `experimental_AstroContainer` **真实渲染
`EntryForm.astro` 组件**并断言渲染出的 HTML，8 个用例：

| 用例 | 断言 |
|---|---|
| `it.each(KINDS)` × 5 | `kind` 隐藏字段逐字等于路由的 kind（`values` 为空）——即验收标准里 `/admin/new/{molecule,concept,case,resource,help}` 五条 |
| 五种互不相同 | 五个渲染结果两两不同，防止"全渲染成同一个值"蒙混 |
| prop 优先于 values | `kind='molecule'` 且 `values.kind='case'` 时结果必须是 `molecule` |
| 失败回填不吞 kind | `values` 带其它字段时 `kind` 仍正确，且回填值照常渲染 |

**测试基础设施（2 个文件，为此测试所必需）**：

- **`vitest.config.ts`**（新增）：`getViteConfig({})`，让 vitest 能编译 `.astro`。这是仓库第一次具备
  渲染 `.astro` 的能力——也正是这个缺口让本 bug 与更早 ITEM-6 的"声称 HTTP 实测却无证据"能溜过去。
- **`tests/astro-modules.d.ts`**（新增）：`declare module '*.astro'`，让 `tsc` 认识 `.astro` import
  （`tsconfig.node.json` 覆盖 `tests/**/*.ts`，否则报 TS2307）。

**不做纯函数替身的原因**：把取值来源抽成纯函数去测，看起来更省事，但**一旦有人把组件改回
`asText(values[name])`（bug 原样复现），纯函数测试依然全绿**——那是给虚假信心的假守卫。
本测试渲染真实组件、断言真实 HTML，bug 在就不可能绿。**负向对照已验证**（见下）。

## 证据

### 修复前（复现，来自 issue report 的原始观测）

五种 kind 的新增页隐藏字段**全部为空**：`<input type="hidden" name="kind" value>`。

### 修复后 · 渲染层（真实 HTTP，真仓库 `npm run dev`）

| 页面 | 渲染结果 |
|---|---|
| `/admin/new/molecule` | `<input type="hidden" name="kind" value="molecule">` |
| `/admin/new/concept` | `<input type="hidden" name="kind" value="concept">` |
| `/admin/new/case` | `<input type="hidden" name="kind" value="case">` |
| `/admin/new/resource` | `<input type="hidden" name="kind" value="resource">` |
| `/admin/new/help` | `<input type="hidden" name="kind" value="help">` |

**回归对照**：编辑页三个词条的 `kind` 值仍正确（`molecule` / `concept` / `case`）。

### 修复后 · 创建闭环（真实浏览器，隔离沙箱）

五种类型**各用浏览器完整创建一次**，全部成功：

| kind | 提交后跳转 |
|---|---|
| molecule | `/admin/edit/molecule/sample-new-molecule` |
| concept | `/admin/edit/concept/sample-new-concept` |
| case | `/admin/edit/case/sample-new-case` |
| resource | `/admin/edit/resource/sample-new-resource` |
| help | `/admin/edit/help/sample-new-help` |

- `content/{kind}/{slug}.md` **全部创建**，frontmatter 含 `kind`、`author: david`、`updatedAt: 2026-09-19`。
- 提交信息**逐字匹配** create 模板：
  `content(molecule/sample-new-molecule): create by david`（五种各一条，已推送到沙箱假远端）。
- 前台：三个词条详情页均 200（标题 `Carbohydrates` / `Homeostasis` / `Nitrogen Cycle`）；
  `/all` 收录三个新词条；`/resources` 与 `/support` 分别出现新 resource 与 help。
- 搜索：`q=Carbohydrates` / `q=Homeostasis` / `q=Nitrogen` 各 `1 match`；
  `suggest.json?q=Carboh` 返回 `{"items":[{"title":"Carbohydrates",...}]}`。
- `npm run check:samples`（沙箱内 10 条样例）→ 退出 0。

### 修复后 · 编辑流程回归（真实浏览器）

编辑 `sample-new-molecule`：`kind` 仍为 `molecule` → 改标题 → 303 回编辑页 → 文件更新 →
提交 `content(molecule/sample-new-molecule): update by david`。**编辑路径无回归。**

### 修复后 · 反向核对

| 用例 | 结果 | 期望 |
|---|---|---|
| `kind=` 为空 | 400 | 400 ✓ |
| `kind=nope` | 400 | 400 ✓ |
| `intent=delete` | 400 | 400 ✓ |
| molecule 夹带 `category`（跨 kind） | 400 | 400 ✓ |
| `/admin/new/notakind` | 404 | 404 ✓ |
| 失败请求是否落盘 | 0 个文件 | 0 ✓ |
| 失败请求是否产生提交 | 提交数 23 → 23 | 不变 ✓ |
| **合法新增是否仍可用** | **303 + 正确提交** | **必须成功 ✓** |

### 回归测试的负向对照（证明它不是假守卫）

把 `EntryForm.astro:30` 临时改回修复前的 `asText(values[name])`，再跑同一套渲染测试：

- **8 个用例全部变红**，首个失败信息为
  `AssertionError: /admin/new/molecule 渲染出的 kind 隐藏字段必须是 molecule: expected null to be 'molecule'`
  —— `null` 说明渲染出的输入框根本没有 `value`，正是原始缺陷的形态。
- 还原修复版后复跑 → **8 passed**。

### 静态检查与测试（真仓库）

- `npm test` → **276 passed / 17 files**（比修复前多出：本 issue 的渲染测试 8 个 + P1 的 dev server 测试 10 个）
- `npm run typecheck` → 通过（含新增的 `tests/astro-modules.d.ts` 声明）
- `npm run build` → 通过
- `npm run check:samples` → 通过（真仓库仍 5 条样例）
- `git diff --check` → clean

## 范围核对

- **业务代码改动**：仅 `src/components/admin/EntryForm.astro` 1 行（`git diff --stat` 确认 1 file / 1 insertion / 1 deletion）。
- **本次新增的测试与其必要基础设施**：`tests/admin/entry-form-render.test.ts`、
  `tests/astro-modules.d.ts`、`vitest.config.ts`（三者均为测试侧，不改业务行为）。
- **未改动**：编辑路由、`parseForm.ts` 的校验与字段白名单、`fields.ts` 的 `FIELD_SCHEMA`、
  任何图片相关代码、`saveEntry` 写入通路、API 端点 `admin/api/save.ts`、`tokens.css` / 设计语言。
- **未做重写**：没有重构后台表单，没有改动已正常工作的编辑流程。
- **提交方式**：本 issue 的改动以**独立 scoped commit** 提交，**未 push**；修复与验证过程中
  真仓库的 `content/`、`public/images/`、`data/` 零改动。
- **写入类验证的隔离方式**：真仓库 `origin` 指向真实 GitHub 仓库，保存成功会真的 push。因此创建/编辑验证
  全部在**隔离副本 + 本地 bare 假远端**中进行（`.codestable/issues/` 之外，位于会话临时目录），
  真仓库从未被写入、从未被推送。

## 后续（未完成项，需 owner 决定）

1. ~~未新增回归测试——验收标准 #10 未满足。~~ **2026-09-19 已补齐**：采用 `experimental_AstroContainer`
   真实渲染测试（见上文"配套的回归测试"），并通过负向对照（回退修复 → 8 个用例全红）。
   **验收标准 #10 现已满足。**
   唯一遗留：`vitest.config.ts` 让全部测试改走 Astro 的 Vite 配置（实测 276 个用例全绿），
   属运行时基础设施变更，值得评审时一并看一眼。
2. **方案 D（可读错误）未做**——验收标准 #9（"不要只有 Bad request"）目前仍未满足：
   `src/admin/saveSubmit.ts:45` 仍把 `kind`/`intent`/`field` 压成 `unreadable`，`src/pages/admin/save.ts:25`
   仍返回裸 `Bad request`。次根因**未修复**，只是主根因修好后这条路已无法从正常 UI 触达。
3. **本次修复未经独立评审**——该后台写入口自 ITEM-6 起从未被独立评审（见游标「待补评审清单」）。
4. **同类缺陷的预防**：根因是"把路由决定字段当数据字段渲染"。本处的隐式契约已消除，且新增的渲染测试
   能挡住本组件的回归；但同类错误若出现在别的组件上，仍要各自补测试（渲染能力已就位，成本已降低）。
5. 另两个 issue 未处理：`2026-09-19-dev-server-exposes-project-files`（P1）、
   `2026-09-19-empty-image-upload-silently-ignored`（P3）——P1 已在后续单独修复，P3 按你的顺序要求暂缓。
