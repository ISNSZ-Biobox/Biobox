---
doc_type: issue-analysis
issue: 2026-09-19-admin-new-entry-400
status: draft
root_cause_type: logic
related: [admin-new-entry-400-report.md]
tags: [admin, form, renderer, root-cause]
---

# 后台新增条目一律 400 根因分析

## 1. 问题定位

| 关键位置 | 说明 |
|---|---|
| `src/components/admin/EntryForm.astro:17` | 从 props 解构出 `kind`——**权威值已经拿在手里** |
| `src/components/admin/EntryForm.astro:30` | `fieldText = (name) => asText(values[name])`：**只从 `values` 取值，完全没用 `kind` prop** |
| `src/components/admin/EntryForm.astro:106` | `hidden` 控件渲染为 `<input type="hidden" name={spec.name} value={fieldText(spec.name)} />`——`kind` 是 FIELD_SCHEMA 里**唯一**的 `hidden` 控件，于是它取的是 `values.kind` |
| `src/admin/fields.ts:38` | `{ name: 'kind', control: 'hidden', required: true }`——确认 `kind` 走的就是上面那条分支 |
| `src/pages/admin/new/[kind].astro:36` | `values={failure?.values ?? {}}`——新增页在全新 GET 时是 **`{}`**，没有 `kind` |
| `src/pages/admin/edit/[kind]/[slug].astro:28,58` | `values` 来自 `entryValues(entry)`，**其中含 `kind`**，所以编辑页正常 |
| `src/admin/parseForm.ts:56` | `if (!KINDS.includes(kind as Kind)) return { error: 'kind' };`——空串不在 `KINDS` 里，直接判失败 |
| `src/admin/saveSubmit.ts:45` | `if ('error' in parsed) return { kind: 'unreadable' };`——**把 `kind`/`intent`/`field` 三种原因压成一个** |
| `src/pages/admin/save.ts:25` | `if (result.kind === 'unreadable') return new Response('Bad request', { status: 400 });`——最终只剩裸文本 |

**决定性对照**（同一组件、同一模板，两条路由结果不同）：

- `src/components/admin/EntryForm.astro:92-93` 把 `_csrf` 与 `intent` **直接从 props 渲染**：
  `<input type="hidden" name="_csrf" value={csrf} />`、`<input type="hidden" name="intent" value={intent} />`
- `kind` 与它们是**同一性质**（都由路由决定、都不是用户填的），却走了 FIELD_SCHEMA 的 `hidden` 分支、从 `values` 里取值。

这个不一致就是缺陷本体。

## 2. 失败路径还原

**正常路径（编辑已有条目）**

1. `GET /admin/edit/molecule/sample-phospholipid` → `findEntry` 命中 → `entryValues(entry)` 产出 `values`，**其中包含 `kind: 'molecule'`**（`edit/[kind]/[slug].astro:28-29`）
2. `EntryForm` 渲染 `value={fieldText('kind')}` → `values.kind` → **`value="molecule"`**
3. `POST /admin/save` → `parseSaveForm` 读到 `kind='molecule'` → `KINDS.includes` 通过（`parseForm.ts:56`）→ 继续 → `saveEntry` → 303 跳回编辑页

**失败路径（新增条目）**

1. `GET /admin/new/molecule` → 无闪存 → `values = {}`（`new/[kind].astro:36`）
2. `EntryForm` 渲染 `value={fieldText('kind')}` → `values.kind` 是 `undefined` → `asText(undefined)` 返回 `''` → **`<input type="hidden" name="kind" value>`（空）**
3. 提交后 `POST /admin/save` → `parseSaveForm` 读到 `kind=''` → `KINDS.includes('')` 为 false → 返回 `{ error: 'kind' }`（`parseForm.ts:56`）
4. `submitSave` 收到 `'error' in parsed` → 返回 `{ kind: 'unreadable' }`，**原因被丢弃**（`saveSubmit.ts:45`）
5. `save.ts:25` → `400`，响应体只有 `Bad request`

**分叉点**：`src/components/admin/EntryForm.astro:106`（配合 `:30`）。
两条路径**共用同一个组件、同一个模板、同一个解析器**，唯一差别是调用方传进来的 `values` 里有没有 `kind`。渲染器把"路由已经决定了的值"当成"从数据里查出来的值"，于是在没有数据可查的新增页上渲染出空值。

## 3. 根因

**根因类型**：`logic`（取值来源接错，不是边界值或状态污染）

**根因描述**：

`kind` 是一个**由路由决定**的字段——`/admin/new/{kind}` 的 `kind` 来自 URL，`/admin/edit/{kind}/{slug}` 的 `kind` 也来自 URL。
但渲染隐藏字段时，`EntryForm` 没有用已经拿到手的 `kind` prop，而是去 `values` 里查 `values.kind`。

`values` 的语义是"**词条当前的值 / 上次提交回填的值**"。同一个东西在编辑页恰好也有 `kind`（来自词条本身），于是这个错误一直没暴露；
而在新增页 `values` 是空的（本来就应该空），`kind` 就渲染成了空串。

解析器（`parseForm.ts:56`）拿这个空串做合法性判断 → 拒绝 → 400。
**值其实一直在组件手上，只是渲染时没被用。**

**是否有多个根因**：**是，两个，主次分明。**

- **主根因（P0 直接原因）**：`EntryForm.astro:30/106` 把路由决定字段当成数据字段渲染。
  没有它，就不会有空 `kind`，后面的 400 不会发生。
- **次根因（为什么难排查）**：`saveSubmit.ts:45` 丢弃 `{error}` 的具体值，`save.ts:25` 把
  `kind` / `intent` / `field` 三种原因压成同一句 `Bad request`；而 `save.ts:19` 的 CSRF 失败也返回同样的
  `Bad request`。三个不同的故障共用一句话，导致从现象完全看不出是"哪个字段没传"。

两条都要修：主根因决定功能是否可用，次根因决定以后再出同类问题时能否被快速定位（也是你验收标准 #9 的要求）。

## 4. 影响面

- **影响范围**：
  1. **5 种内容类型的全部新增入口**失效（`/admin/new/{molecule,concept,case,resource,help}`）——100% 复现。
  2. **`kind`/`intent` 解析失败的用户可见反馈**全是裸 `Bad request`（不限于新增页）。注意：**`/admin/save`
     的 JSON `kind` 缺失也会落到同一句**，但那条路径在 API 端点是独立实现，不受本次修复影响。
  3. 仓库里未跟踪的 `docs/dev/team-quickstart.md` 正在教组员"创建内容"，第一步即撞上。
- **潜在受害模块**：
  - `src/pages/admin/new/[kind].astro`（唯一受害路由）
  - 任何**将来**新增的、传 `kind` 但 `values` 不含 `kind` 的入口——同一模式会再踩（这也是为什么修在渲染器比修在路由更稳）
  - Epic 整体验收的"编辑闭环"（登录 → 改内容 → 提交 → 前台刷新即变）——**当前只有"改"能用，"建"不可用**
- **数据完整性风险**：**无**。失败发生在任何写入之前（`parseSaveForm` 早于 `saveEntry`），沙箱实测确认零落盘、零提交、工作区干净。
- **严重程度复核**：**维持 P0**。理由：内容创建是后台的核心用途，5 种类型无一可用，且直接卡住 Epic 的编辑闭环验收。
  唯一"减轻"之处是编辑路径可用、且无数据损坏，但不足以降级。

## 5. 修复方案

### 方案 A（推荐）· 渲染器直接使用权威值

- **做什么**：`src/components/admin/EntryForm.astro:30` 让 `kind` 认 prop，不再去 `values` 里找：
  ```ts
  const fieldText = (name: string): string => (name === 'kind' ? kind : asText(values[name]));
  ```
  同时把 `fieldArray`（`:33`）与 `sourceLines`（`:42`）、`exampleQ`（`:56`）保持在 `values` 上——它们对应的控件是
  `checkboxGroup` / `sources` / `exampleQ`，**不包含 `kind`**，无需改动。
- **优点**：改动最小（1 行）；一次修好全部 5 种 kind；修在根因所在处——渲染器不再依赖"调用方必须把路由决定字段塞进 `values`"这条没写下来的隐式契约；编辑页行为不变（编辑页 `values.kind` 与 prop 本来就相等）；不碰契约、不碰解析器、不碰白名单。
- **缺点 / 风险**：`fieldText` 里出现一次字段名特判。可接受——`kind` 是 FIELD_SCHEMA 里**唯一**的 `hidden` 控件，且 `_csrf`/`intent` 已经是"按 prop 渲染"的先例。
- **影响面**：只动 `src/components/admin/EntryForm.astro` 1 行。不影响编辑流程、不影响图片逻辑、不影响 API 端点。

### 方案 B · 调用方播种 values

- **做什么**：`src/pages/admin/new/[kind].astro:36` 改成
  `values={{ kind, ...(failure?.values ?? {}) }}`。
- **优点**：同样 1 行；不引入字段名特判。
- **缺点 / 风险**：修在调用方而不是根因处——"渲染路由决定字段必须由调用方播种"这条隐式契约仍然没有落下来，将来新增第三个入口（例如批量新建）会再踩同一个坑；且 `failure.values` 与 `kind` 的覆盖顺序需要小心（顺序写反会让闪存里的值压掉 prop）。
- **影响面**：只动 `src/pages/admin/new/[kind].astro` 1 行。

### 方案 C · 结构性对齐 `_csrf`/`intent` 的渲染方式

- **做什么**：在 `EntryForm.astro:92-93` 旁显式渲染 `<input type="hidden" name="kind" value={kind} />`，并让
  `:106` 的循环跳过 `kind`。
- **优点**：结构上最一致——`kind` 与 `_csrf`/`intent` 同属"路由决定字段"，三者用同一种方式渲染。
- **缺点 / 风险**：改动比 A 大（2 处 + 需要确保 FIELD_SCHEMA 仍保留 `kind` 条目，否则 `tests/admin/fields.test.ts:15-19`
  的同集合断言会红）；且 `kind` 是唯一的 `hidden` 控件，跳过之后 `hidden` 分支（渲染器 1 处、`parseForm.ts` 1 处）
  成为死代码，留着碍眼、清理则进一步扩大改动面。
- **影响面**：`EntryForm.astro` 2 处；可能牵连 `fields.ts` / `parseForm.ts` / 既有防漂移测试。

### 方案 D（独立，建议一并做）· 给次根因一个可读出口

- **做什么**：让 `kind`/`intent` 这类"请求本身不完整"的失败有可读反馈，而不是裸 `Bad request`。
  最小做法：`saveSubmit.ts:45` 不再压成 `unreadable`，而是带上具体原因；`save.ts:25` 据此返回一段**可读的 400 页面**
  （例如说明"表单缺少必要的类型信息，请回到列表重新打开表单"）。
  **白名单违规（`{error:'field'}`）继续保持不带引导的 400**——那是篡改/夹带信号，不该给出可操作提示。
- **优点**：满足你的验收标准 #9；把"三个故障共用一句话"这个排查障碍拆开。
- **缺点 / 风险**：动了错误呈现路径，需要在测试里同时断言"白名单违规仍是 400"与"kind 缺失变成可读 400"。
- **影响面**：`src/admin/saveSubmit.ts`、`src/pages/admin/save.ts`，外加 `tests/admin/saveSubmit.test.ts` /
  `tests/pages/save-endpoint.test.ts` 的相关断言。

### 推荐方案

**推荐 A，并把 D 一并做（D 按最小形态）。** 理由：

1. **A 是 1 行、修在根因处**：值本来就在组件手上，让渲染器用它；不引入调用方契约，不会再踩第二次。
2. **不选 B**：B 只是把同一处错误从"渲染器猜"改成"调用方保证"，隐式契约没消除。
3. **不选 C**：结构上更漂亮，但它是本次改动面最大的选项，还会留下死代码或连带清理 `fields.ts`/`parseForm.ts`——与你"不要重写整个后台表单""最小修复"的要求冲突。C 值得作为独立的重构任务另起，不该塞进一个 P0 热修。
4. **D 是你验收标准 #9 的明文要求**，且成本很小；它不改变任何成功路径。

## 6. 最小修复方案（明确边界）

- **改**：`src/components/admin/EntryForm.astro`（1 行）＋（若采纳 D）`src/admin/saveSubmit.ts`、`src/pages/admin/save.ts`。
- **不改**：编辑路由、`parseForm.ts` 的校验与白名单逻辑、`fields.ts` 的 FIELD_SCHEMA、任何图片相关代码、`saveEntry` 写入通路、API 端点 `admin/api/save.ts`。
- **不动契约**：DEC-2 字段表、FIELD_SCHEMA↔ALLOWED_FIELDS 同集合断言、`kind` 必须由请求体携带这一既有设计（`parseForm.ts:56` 保留）。

## 7. 是否需要新增路由或表单回归测试

**需要，而且这是本 issue 必须补上的一环**——这个缺陷能活到今天，正是因为 `tests/` 下**没有任何测试渲染过后台表单**
（现有 `tests/admin/*` 只测 `fields` / `flash` / `saveSubmit` 的纯函数，`tests/pages/save-endpoint.test.ts` 直接
import 端点模块调 `POST`，绕过了渲染）。你的验收标准 #10 也明确要求"覆盖新增表单的 kind 传递"。

三条可行路线（现状：仓库**没有任何 `.astro` 渲染测试设施**）：

| 路线 | 做法 | 成本 | 能覆盖什么 |
|---|---|---|---|
| **1（推荐）纯函数守护** | 把"路由决定字段的取值来源"抽成一个导出的小函数放 `src/admin/fields.ts`（该模块已经是 FIELD_SCHEMA 的归宿），单测直接断言 `kind` 只认 prop、不受 `values` 影响 | ~3 行抽取 + 1 个用例，**零新设施** | 直接锁住根因；将来谁把来源改回 `values` 立刻变红 |
| 2 Astro 容器渲染测试 | 用 `astro/container`（**已确认本版可用**，`astro/container` 与 `astro/config` 均可解析）真正渲染 `/admin/new/{kind}`，断言 HTML 含 `name="kind" value="{kind}"` | 需新增 `vitest.config.ts` + 渲染夹具，等于给仓库引入**第一套**渲染测试设施 | 最强（端到端断言渲染结果），但**超出 P0 热修的最小范围** |
| 3 不新增测试 | 只做人工 HTTP 验证并在 fix-note 记录 | 0 | 不满足验收标准 #10，且同类缺陷仍会溜过 |

**推荐路线 1**。注意它是**一次"为了让 #10 可测"的最小抽取，不是顺手重构**——如果你认为连这个抽取都算超范围，
那就退到路线 2（更重但不动业务模块结构）或路线 3（并接受该项验收标准的缺口）。**这一点需要你拍板。**

## 8. 五种 kind 的验证计划

修复后按下面顺序做**真实 HTTP / 浏览器**验证（不能只跑 typecheck）：

**A. 隐藏字段渲染（每种 kind 各一次，共 5 次）**
1. 登录后台，逐个打开 `/admin/new/{molecule,concept,case,resource,help}`
2. 断言渲染出的 HTML 为 `<input type="hidden" name="kind" value="{对应的 kind}">`——**修复前 5 个全为空**

**B. 创建闭环（每种 kind 各一次，共 5 次）**
3. 填合法内容 → 提交 → 断言 303 且跳到 `/admin/edit/{kind}/{slug}`
4. 断言 `content/{kind}/{slug}.md` 已创建，frontmatter 字段正确（含 `kind`、`author`、`updatedAt`）
5. 断言 `git log -1 --format=%s` 逐字匹配 `content({kind}/{slug}): create by {actor}`
6. 断言前台的 `/all` 列表、对应详情页、以及 `/search?q={标题片段}` 都能看到新条目

**C. 编辑流程回归（防"修 A 坏 B"）**
7. 编辑一条已有词条并保存 → 断言仍然 303、仍然产生 `update` 提交
8. 断言编辑页的 `kind` 隐藏字段值仍等于该词条的 kind

**D. 反向核对（合法新增不受影响，非法仍然被拒）**
9. `/admin/new/notakind` → 仍返回 404
10. 手工构造 `kind=` 为空 / 为 `concept` 跨 kind 夹带的请求 → 仍被拒（且按方案 D 有可读提示；白名单违规仍是 400）
11. 断言 `content/` 下没有因失败请求产生任何文件、`git status` 干净

**E. 既有测试与静态检查**
12. `npm test`（应 ≥258 通过，含新增用例）、`npm run typecheck`、`npm run build`、`npm run check:samples`

**验证环境注意**：仓库 `origin` 指向真实 GitHub 仓库，**保存成功会真的 push**。
因此 B/C 的写入验证必须在**隔离副本 + 本地 bare 假远端**中进行（本次验收已用此法），绝不在真仓库上跑。

## 附：本次分析用到的输入

- 问题报告：`admin-new-entry-400-report.md`（`status` 已按负责人指令由 `draft` 对齐为 `confirmed`）
- `.codestable/attention.md`：已读，**仍为空模板**（记忆债，未提供线索）
- `.codestable/architecture/ARCHITECTURE.md`：已读，后台写回部分只写了模块职责，未涉及表单渲染细节
- `.codestable/compound/`：**空**，无相关 trick / learning 可引用
- `.codestable/requirements/`：空
