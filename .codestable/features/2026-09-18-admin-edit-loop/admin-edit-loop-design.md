---
doc_type: feature-design
feature: 2026-09-18-admin-edit-loop
status: draft
summary: 组员的线上编辑器：按 kind 生成的新增/编辑表单、表单到 DEC-2 字段的解析层、专供表单的 HTML 保存端点（复用 ITEM-5 的 saveEntry），以及保存后的跳转与字段级错误回显。
tags: [admin, form, editor, save-entry, ux]
epic: biobox-foundation
item: ITEM-6
---

# ITEM-6 · admin-edit-loop 设计

## 0. 概念与术语

| 术语 | 定义 | 归属 |
|---|---|---|
| **字段规格 field spec** | 面向**表单**的字段清单：每个字段的显示名、控件类型、是否必填、选项来源 | **新增**（与 `ALLOWED_FIELDS` 是"校验视角"互为对照） |
| **表单解析层** | 把浏览器提交的 `FormData` 解析成 `fields` / `blocks` / `image` 的纯函数 | **新增** |
| **HTML 保存端点** | `POST /admin/save`，走普通表单提交，复用 ITEM-5 的 `saveEntry`，成功跳转、失败回显表单 | **新增** |
| **新增入口 / 编辑入口** | `/admin/new/[kind]` 与 `/admin/edit/[kind]/[slug]`，两条不同路由 | **新增** |
| **intent** | `create` \| `update`，由入口决定并经隐藏字段提交 | 沿用（ITEM-5 的 Q2 裁定） |
| **saveEntry** | ITEM-5 交付的唯一写入服务（互斥 + 八步 + 回滚） | 沿用，**不修改** |

已有并复用、**不重新实现**：`saveEntry`（`src/server/writeback.ts`）、`validateEntry` / `ALLOWED_FIELDS` / `BODY_BLOCKS`（`src/content-engine/`）、`loadTaxonomy`、`currentSession` / `hasCsrfField` / `CSRF_VALUE`（`src/server/session.ts`）、`allEntries` / `findEntry`。

## 1. 范围与复杂度档位

**做**

1. `GET /admin/new/[kind]`：新增表单；`GET /admin/new`：类型选择（普通 GET 表单，无 JS）。
2. `GET /admin/edit/[kind]/[slug]`：编辑表单；slug 不存在时**渲染"找不到"页并返回 404**。
3. 按 kind 生成表单的渲染层（5 种类型全覆盖，含 molecule 的 `subtype` 条件出现）。
4. `FormData` → `SaveDraft` 的解析层（纯函数，可单测）。
5. `POST /admin/save`：HTML 端点，成功 → `303` 跳回编辑页；失败 → 重渲染表单并逐字段报错。
6. `/admin` 列表加"新增"与每条记录的"编辑"链接。
7. `subtype` 的**条件出现**：选项与是否显示都由所选 `type` 的 `subtypes` 决定。

**明确不做**

- 删除词条、改名、批量改值、草稿箱、多图、所见即所得（DEC-11 / DEC-12 非目标）。
- 改分类表（DEC-3：改值走手工 + 一次提交，**不在保存接口内**）。
- 前台页面上的编辑入口（只在 `/admin` 内）。
- **任何客户端 JS**：表单必须是普通 HTML 表单即可完成全流程。
- 富文本预览、图片裁剪、上传进度条。

**复杂度档位：中高。** 触碰信任边界（新增一个写入口）与写入通路的**输入端**（表单字段 → DEC-2 字段的映射错一位就会写坏内容）。不改数据模型、不改并发语义。

## 2. 设计

### 2.1 名词层

#### `src/admin/fields.ts`（新增）

**现状**：DEC-2 的字段规则只存在于**校验视角**——`ALLOWED_FIELDS`（`types.ts:12-30`）给出每类允许的字段名，`entry.ts` 用 `requireString` 等逐条检查。没有任何"表单视角"的描述（该用什么控件、选项从哪来）。

**变化**：新增面向表单的规格。

```ts
export type Control =
  | 'hidden' | 'readonly' | 'text' | 'textarea' | 'sources'
  | 'select' | 'radio' | 'checkboxGroup' | 'number' | 'exampleQ' | 'file';

export type OptionSource =
  | 'units' | 'tags' | 'functions' | 'moleculeTypes' | 'subtypes'
  | 'conceptCategories' | 'levels' | 'resourceKinds';

export interface FieldSpec {
  name: string;                 // 必须与 DEC-2 字段名逐字一致
  label: string;
  control: Control;
  required: boolean;
  lockedOnEdit?: boolean;       // slug：编辑时只读展示但照常提交
  optionsFrom?: OptionSource;   // subtype 用 'subtypes'：选项来自所选 type 的 subtypes
  maxLength?: number;
}

export const FIELD_SCHEMA: Record<Kind, readonly FieldSpec[]>;
```

**控件取值说明**（实现期修正，原设计只列了 6 个）：`hidden`（kind 等由路由决定的值）、
`readonly`（slug 编辑时只读）、`sources`（一行一条的专用多行文本，区别于普通 `textarea`）、
`exampleQ`（复合控件：题面 + 答案两个输入合并成一个 `exampleQ` 对象）。

**防漂移的机械保障**（本设计的关键约束）：字段规格与校验白名单**必须同集合**，由测试机械断言：

```
对每个 kind：{FIELD_SCHEMA[kind] 的 name 集合} ∪ {服务端字段 author/updatedAt/sample}
            === {ALLOWED_FIELDS[kind] 的集合}
```

这条断言的作用：将来有人往校验白名单加了字段却忘了加进表单 → 测试变红；反之亦然。**不靠自觉。**

#### `src/admin/parseForm.ts`（新增）

**变化**：新增纯函数，把 `FormData` 变成写回服务要的输入。

```ts
export interface ParsedForm {
  kind: Kind;
  intent: 'create' | 'update';
  fields: Record<string, unknown>;
  blocks: Record<string, string>;
  image: File | null;           // 见下方说明
}

export function parseSaveForm(form: FormData): ParsedForm | { error: string };
```

**实现期修正**：`image` 返回的是浏览器提交上来的 `File` 对象，而不是 ITEM-5 的 `UploadedImage`
（`{ fileName, bytes }`）。原因：读出字节需要 `await file.arrayBuffer()`，那会让解析层变成异步的；
保持解析层同步纯函数更易测。**字节读取由端点在调用 `saveEntry` 前完成**，转换只此一处。

**表单级开关 `removeImage`（不属于 DEC-2 字段，故不在 `FIELD_SCHEMA` 里）**：勾选后解析层丢弃
上传的文件，并同时不写 `image` / `imageAlt` / `caption`（DEC-2 要求"无 image 则 imageAlt 与 caption
均不得出现"）。没有这个开关，组员上传错图后无法清除。旧图片文件仍留在 `public/images/` 下
（沿用 ITEM-5 的已知限制）。

**控件 → DEC-2 值的映射约定**：

| DEC-2 字段 | 表单控件 | 解析规则 |
|---|---|---|
| `title` / `slug` / `url` / `why` / `imageAlt` / `caption` | 单行文本 | 去首尾空白；空串视为缺省（不写该字段） |
| `level` | 单选 | `SL` / `HL` / `BOTH` |
| `type` / `category` / `resourceKind` | 下拉 | 选项来自分类表 |
| `units` / `tags` / `functions` | 复选框组（同名多值） | `formData.getAll(name)`；一个不选 → 视为缺省 |
| `subtype` | 下拉 | 由所选 `type` 的 `subtypes` 决定是否出现 |
| `sources` | **多行文本，一行一条** | 每条 `label | url`（`|` 可省略），**按第一个 `|` 切分** |
| `exampleQ` | 两个单行文本 | 字段名 `exampleQ.question` / `exampleQ.answer` |
| `order` | 数字输入 | 转整数 |
| 正文块 | 每块一个多行文本 | 键名即块名（`Definition` 等），空块交由 `validateEntry` 拒绝 |
| `image` | 文件输入 | 仅取文件名与字节；扩展名规则由 ITEM-5 判定 |

- **`sources` 为什么用多行文本而不是重复行**：重复行在无 JS 下**必须**预设行数上限，那是一个契约里没有的隐藏上限（`sources[]` 只规定 ≥1，没有上限）。多行文本无上限、无需 JS、界面上直接给格式提示。
- **`intent` / `kind` 由隐藏字段提交**，不由 URL 推断：这样新增与编辑的语义差异在**请求体里可见**，便于排查。

#### `POST /admin/save`（新增 HTML 端点）

**为什么是独立端点、而不是改造 ITEM-5 的 `POST /admin/api/save`**：

- ITEM-5 的 JSON 端点被 DEC-5 明文定义（请求头 CSRF、错误码表）。改它的入参格式会使其**已完成的评审对象失效**，需重跑评审。
- 普通 HTML 表单无法构造 JSON。若无 JS 又要走原端点，浏览器会把 JSON 错误直接显示给组员。
- 两个端点**共用同一个 `saveEntry`**，因此共用一个临界区、一套错误码——差异只在"认证凭据的携带方式"与"结果的呈现方式"。

**CSRF 的差异**：API 端点按 DEC-5 要求校验请求头；HTML 端点校验表单里的 `_csrf` 隐藏字段（`session.ts` 已有 `hasCsrfField`，`/admin/api/logout` 的表单正是这个用法）。两者都不放行无凭据的写请求。

### 2.2 编排层

```
GET  /admin/new              → 类型选择（普通 GET 表单）
GET  /admin/new/[kind]       → 新增表单，intent=create
GET  /admin/edit/[kind]/[slug] → 编辑表单，intent=update
                                 slug 不存在 → 404 + "找不到"
POST /admin/save
  1 会话无效            → 303 跳 /admin/login
  2 缺 _csrf 字段        → 400 页面（不落盘）
  3 parseSaveForm  失败 → 重渲染表单 + 顶层错误
  4 saveEntry(...)      ← ITEM-5，唯一写入通路
       ok:false         → 按 code 重渲染表单：字段级错误挂到对应输入项，
                          并**保留组员已填的每个值**（不让人重打一遍）
       ok:true          → 303 跳 /admin/edit/{kind}/{slug}（新建则跳新 slug 的编辑页）
```

**流程级约束**

1. **`saveEntry` 是唯一写入通路**：HTML 端点不得自己碰文件、git 或校验。所有写入语义（互斥、回滚、错误码）继续由 ITEM-5 负责，本子项只是它的第二个调用方。
2. **失败必须保留用户输入**：重渲染时把提交上来的值回填到表单。丢输入 = 组员重打一遍 = 这类工具最容易失去信任的地方。
3. **不在前端做校验**：唯一的校验权威仍是 `validateEntry`。表单只负责"显示字段、收集值、把错误挂回字段"。
4. **无 JS 可用**：所有路由都是普通 GET，唯一的写操作是普通表单 POST。
5. **错误码 → 页面文案的映射只有一处**（`saveEntry` 的 code 是唯一来源）。

### 2.3 挂载点

| 位置 | 动作 | 删了它 feature 还在吗 |
|---|---|---|
| `src/pages/admin/new/[kind].astro`、`src/pages/admin/new/index.astro` | 新增入口 | **不在** |
| `src/pages/admin/edit/[kind]/[slug].astro` | 编辑入口 | **不在** |
| `src/pages/admin/save.ts` | `POST`，调 `saveEntry` | **不在** —— 无写入入口 |
| `src/admin/fields.ts` | 表单渲染读它 | **不在** —— 表单无字段可渲染 |
| `src/admin/parseForm.ts` | 端点调它 | **不在** —— 无法从请求构造输入 |
| `src/components/admin/EntryForm.astro` | 被三个路由复用 | **不在** |
| `src/pages/admin/index.astro` | 只加"新增"与"编辑"链接 | 在（列表本身是 ITEM-4 的） |
| `src/server/writeback.ts` | **不修改** | 在 |

### 2.4 微重构

**无。** 全部是新增文件；对既有文件的改动只有 `admin/index.astro` 加两个链接。

### 2.5 已知限制（如实记录，不静默）

1. **单位选项显示 slug 而非标题**：`loadTaxonomy` 只返回 slug 集合，不返回 `units[].title`。当前唯一单位是 placeholder（标题就是 "TBD"），显示 slug 无实际损失。若要显示标题，需扩展 taxonomy 读取接口——属独立小改动，本子项不做。
2. **`sources` 的 `label` 不能含 `|`**：解析按第一个 `|` 切分。含 `|` 的标题会被截断。记为已知限制。
3. **`subtype` 的选项切换需要重新提交页面**：选了 `type` 之后，`subtype` 的可选值要等页面刷新才更新（无 JS 的必然结果）。表单上会写明。

## 3. 关键场景清单（ITEM-6 验收逐条落地）

| # | 场景 | 证据形式 |
|---|---|---|
| 1 | 5 种类型各改一条 `sample-*` 并成功保存 | 集成测试：5 个 kind 各一次 POST → 200/303 + 文件已变 |
| 2 | 新增入口能创建新 `sample-*` | 集成测试：POST create → 新文件 + 提交信息含 `create` |
| 3 | slug 已占用时报错且不覆盖 | 集成测试：同 slug 再 create → 页面含占用提示，且原文件字节未变 |
| 4 | 编辑入口传不存在的 slug → 404 且提示"找不到" | 路由测试：GET 该路由得 404 且正文含提示 |
| 5 | 前台立即反映改动 | 集成测试：保存后读前台路由，正文含新标题 |
| 6 | 保存后同进程内立即可被搜索命中 | 集成测试：保存后 `searchEntries` 命中 |
| 7 | `carb` 类分子的表单不显示 subtype 输入 | 渲染测试：carb 的表单无 `subtype` 控件；lipid 的有 |
| 8 | 非法值被拒且不落盘、错误指出字段 | 集成测试：缺 `title` → 页面报错含 `title`，文件未变 |
| 9 | `author`/`updatedAt` 由服务端写入，客户端传值被忽略 | 集成测试：表单里伪造这两个字段 → 落盘值仍是服务端值 |
| 10 | **字段规格与校验白名单同集合**（机械防漂移） | 单测：逐 kind 断言集合相等 |
| 11 | 保存失败时表单保留组员已填的值 | 渲染测试：缺一个字段提交 → 其余字段的值出现在返回页面里 |
| 12 | 无 JS 可完成全流程 | 全部路由为普通 GET + 唯一写操作为普通表单 POST；由路由实现方式保证 |
| 13 | 路径与越权输入仍被拒 | 集成测试：`../evil` slug、越权字段 → 不落盘 |

**反向核对项**：**不修改** `src/server/writeback.ts` 与 `src/pages/admin/api/save.ts`（ITEM-5 的评审对象保持有效）；不新增运行时依赖；不引入客户端 JS；未改 `tokens.css` 语义与设计语言；未改 `search.ts` 排序语义。

## 4. 需要 owner 知道的一件事（不阻塞）

**后台新表单的样式**：**推荐用 Tailwind 工具类**（具体用原生 HTML 控件，见下方实现期修正），而不是后台现有的旧 class 词汇表。

理由：旧 class 是 UI 改造的过渡期设施，改造完成后要拆；新页面不该建在注定要拆的地基上。代价：后台会短暂新旧混用（`/admin` 与 `/admin/login` 仍是旧样式）。若 owner 更希望"后台先统一成旧的"，则反过来做——这是一个可逆的样式选择，不影响契约。

**实现期修正（重要）**：具体做法是 **Tailwind 工具类 + 原生 HTML 控件**，**不使用 shadcn 的交互组件**。
原因：shadcn 的 `Select` / `Checkbox` / `RadioGroup` 是 Radix 的 React 组件，必须水合才能工作——
引入它们就等于引入客户端 JS，与本设计的"无 JS 可用"硬性要求直接冲突。原生 `<select>` / `<input
type="checkbox">` / `<input type="radio">` 无需任何脚本，配合 Tailwind 类即可达到一致的观感。

## 4.5 关于 `levels` / `resourceKinds` 的来源（**结论已更正**）

**更正记录**：本节最初写的是"需要扩展 `ReferenceBundle` 增加这两个字段"。**该结论是错的**，已核实推翻：

- `LEVELS`（`types.ts:4`）与 `RESOURCE_KINDS`（`types.ts:7`）**是已导出的常量**；
- 而且**校验器读的就是它们**——`entry.ts:268` 用 `LEVELS` 校验 `level`、`entry.ts:338` 用
  `RESOURCE_KINDS` 校验 `resourceKind`。

因此这两个值的 canonical 来源是 **TypeScript 常量，不是 `taxonomy.json`**（DEC-2 里它们本就是内联枚举，
而非"值∈分类表"）。**表单下拉直接复用这两个常量**：与校验器同源，漂移在物理上不可能。

**结论：不需要改动 `src/content-engine/reference.ts`。** 上一轮记录的"方案外文件改动"作废，
`reference.ts` 不在本次改动范围内。

**顺带发现（不在本次范围，记录待后续）**：`KINDS`（`types.ts:1`）同样是已导出的常量，但
`src/server/writeback.ts` 与 `src/pages/admin/api/save.ts` 各自硬编码了一份同内容的字面量。
这两个文件属 ITEM-5 的**冻结评审对象**，本次**不动它们**（保持评审对象与当前代码一致）；
新写的 `parseForm.ts` 已改为直接 import `KINDS`。那两处重复待 ITEM-5 评审时处置。

> 顺手发现：`src/server/writeback.ts:17`、`src/pages/admin/api/save.ts:14` 重复定义了已导出的
> `KINDS`；`src/content-engine/load.ts:36` 亦有一处同内容字面量。不在本次范围，记录待后续 issue。

## 4.6 实现期修正（三处，均已落地并验证）

**修正一：`.astro` 页面导出的 POST 处理器不被执行。**
原计划让表单提交回它自己所在的页面、由页面导出 `POST` 就地重渲染。**实测证伪**：向
`POST /admin/new/case` 发请求得到的是 `200 text/html`（页面被正常渲染），说明处理器没有接管
——Astro 在这个版本上把页面 POST 当成了普通页面渲染。
**改回**：独立的 `.ts` 端点 `POST /admin/save`（设计原文即如此），两个表单页保持**纯 GET**。

**修正二：失败后的状态传递用「一次性 token + 进程内小缓存」，不用 `rewrite` 也不用 `locals`。**
- `Astro.rewrite()` 实测可用（页面确实就地重渲染了），但它**保持 `Astro.url` 为原始 POST 地址**，
  所以重定向后的页面读不到我附加的查询参数 ✗；
- 在 POST 处理器里写 `locals` 也**不会**出现在重写后的渲染里 ✗。
- **最终方案**：失败 → `303` 跳到表单页并带上 `?resume={token}`，值存在 `src/admin/flash.ts` 的
  进程内 Map 里（`putFlash`/`takeFlash`，**取一次即删**、容量封顶 50 条）。这是标准的
  POST–Redirect–GET，顺带避免了刷新导致重复提交。
- **前提**：进程内状态要求单实例部署——这与 DEC-5 已锁的「禁 pm2 cluster」一致，非新增约束。

**修正三：请求体字段白名单必须在**边界**上拒绝，不能静默丢弃。**
初版 `parseSaveForm` 只挑出 `FIELD_SCHEMA` 认识的字段，于是 `case` 夹带 `type` 时被**静默丢弃**、
校验器根本没机会拒绝它，**结果保存成功**。但 DEC-2 第 114 行明确规定「出现本 kind 允许集之外的
任何字段 → 400 `invalid_field`」。已改为：解析前先比对全部提交键名，出现白名单外的键即返回错误，
端点据此返回 400。**静默丢弃虽然结果安全，但不符合契约，且会掩盖篡改。**

## 4.7 已知限制（补充）

- **保存失败后需要重新选择图片文件**：浏览器的安全策略不允许服务端回填文件输入框，所以「上传了
  图片但保存被拒」时，组员要重新选一次文件。文本类字段全部保留。
- **失败页地址里会出现 `?resume=<uuid>`**：一次性 token，取完即失效；刷新会得到一个空表单
  （编辑页仍是该词条的原值）。

## 5. 风险

- **表单与校验漂移**（最大的长期风险）：已用场景 10 的机械断言封住。
- **无 JS 的往返成本**：每次校验失败要整页重刷。对内部工具可接受，且换来的是任何设备可用。
- **新增了一个写入口**：`POST /admin/save` 使写入口从 1 个变 2 个。两者共用 `saveEntry`，因此并发与回滚语义不变；但评审时必须覆盖"两个入口是否都挡住了未授权与缺 CSRF 的请求"。
- **图片上传的表单编码**：表单必须带 `enctype="multipart/form-data"`，否则文件不会被提交（无报错，只是悄悄没有图片）。
