---
doc_type: issue-analysis
issue: 2026-09-19-empty-image-upload-silently-ignored
status: confirmed
root_cause_type: logic
related: [empty-image-upload-silently-ignored-report.md]
tags: [admin, image, edge-case, form]
---

> **owner 已确认：采用方案 A**（`src/admin/parseForm.ts:108` 去掉 `&& upload.size > 0`）。
> 修复已按此执行并验证，见 `empty-image-upload-silently-ignored-fix-note.md`。

# 上传 0 字节图片被静默忽略：根因分析

## 1. 问题定位

| 关键位置 | 说明 |
|---|---|
| `src/admin/parseForm.ts:108` | **主根因**。判定"用户有没有上传文件"的条件里含 `&& upload.size > 0`。0 字节文件这个条件为假 → 掉进 `else` |
| `src/admin/parseForm.ts:110-113` | `else` 分支把**旧图文件名**回填进 `fields.image`，函数返回的 `image` 保持 `null`。于是"选了空文件"和"根本没选文件"在返回值上**完全无法区分** |
| `src/admin/saveSubmit.ts:59-62` | 只用 `parsed.image === null` 判断要不要构造图片。为 `null` 时传 `image: null` |
| `src/server/writeback.ts:127` | **`if (draft.image !== null) {`** —— 所有图片校验（含空文件）都在这个守卫体内 |
| `src/server/writeback.ts:129-130` | `bytes.byteLength === 0` → 415 `bad_image`。**这是唯一一条"图片为空"的校验，但它在 `:127` 的守卫体内，HTML 表单路径永远进不来** |
| `src/admin/saveSubmit.ts:25` | `bad_image` 的**用户可见文案已经写好**，且明确写着 `and not empty.`——但从 HTML 表单路径不可达 |
| `src/pages/admin/save.ts:27` | 拒绝时走 `seeOther(...?resume=putFlash(failure))`——**反馈通道本身是通的**，只是没有被触发 |
| `src/pages/admin/api/save.ts:69` | API 路径的判定只有 `typeof upload !== 'string'`，**没有** `size > 0` → 同一个 0 字节文件会抵达 `:130` 被正确拒绝 |
| `src/server/writeback.ts:159 / :187` | `preHead` 与 `git commit --allow-empty`。所有**真失败**的返回都在 `:159` 之前，所以不产生提交；而本 issue 的场景**不是失败**，会一路走到 `:187` |

### 实测验证（只读探针，未改仓库代码）

用 Node 直接调用 `parseSaveForm`，构造 5 种输入（探针在会话临时目录，未落进仓库）：

```
① 0 字节 png，有 hidden image : parsed.image = null（视为没上传） | fields.image = "sample-phospholipid.png"
② 70 字节 png，有 hidden image: parsed.image = ok.png 70B        | fields.image = null
③ 0 字节 png，无 hidden image : parsed.image = null（视为没上传） | fields.image = null
④ 70 字节 png，无 hidden image: parsed.image = ok.png 70B        | fields.image = null
⑤ 完全没选文件，有 hidden image: parsed.image = null（视为没上传） | fields.image = "sample-phospholipid.png"
```

**① 与 ⑤ 的输出逐字节相同。** 这就是根因的直接证据：0 字节文件对下游而言与"没选文件"不可区分。

对照：同一个 `File(name="empty.png", size=0)` 经 `api/save.ts:67-71` 取出时被当作**正常上传**
（判定只有 `typeof !== 'string'`），会一路抵达 `writeback.ts:130` 得到 415 `bad_image`。

## 2. 失败路径还原

**正常路径（0 字节以外的所有情况）**

用户选文件 → 浏览器发 `imageFile` 分片 → `parseForm.ts:108` 判定成立 → `image = upload`
→ `saveSubmit.ts:59` 构造 `{fileName, bytes}` → `writeback.ts:127` 进入校验
→ 扩展名/大小/空都合规 → 写图片 + 写词条 + 一次提交 → 保存成功。

**失败路径（0 字节）**

1. 用户在编辑页选一个 0 字节 `empty.png`，点 Save
2. `parseForm.ts:107` 取到 `File(name='empty.png', size=0)`
3. `parseForm.ts:108` —— **分叉点**。`upload.size > 0` 为 `false` → 条件整体为假
4. 走 `:110-113` 的 `else`：把表单里的旧图名 `sample-phospholipid.png` 塞进 `fields.image`；
   `image` 变量保持 `null`
5. `saveSubmit.ts:59` 看到 `parsed.image === null` → 传 `image: null`
6. `writeback.ts:127` 的 `if (draft.image !== null)` 为假 → **整块图片校验被跳过**，包括 `:129` 的空文件检查
7. `saveEntry` 把它当成一次**普通的、没有图片变更的 update**：校验通过 → 写词条文件
   （`toRawEntry` 会把 `updatedAt` 刷成今天）→ `git add` → `:187` `git commit --allow-empty` → 推送成功
8. 返回 `{ok: true}` → `saveSubmit.ts:78` → `save.ts:27` 跳到 `/admin/edit/molecule/sample-phospholipid`
9. 用户看到：**跳回编辑页、无任何提示、旧图还在**，而仓库多了一条提交

**分叉点：`src/admin/parseForm.ts:108`** —— 判定的是"有没有一个**非空**文件"，而不是"用户到底选没选文件"。
多出来的 `&& upload.size > 0` 把"选了但为空"（非法）和"没选"（合法）压进了同一个分支。

**附带解释报告里那条"容易混淆的观测"**：若 0 字节上传时表单里**没有** `image` 隐藏域，
`fields.image` 也拿不到值，但用户填的 `imageAlt` 还在 → 触发 DEC-2 的"有 `imageAlt` 就必须有 `image`"
→ `saveSubmit.ts:89` 显示 `Image alt text could not be accepted.`
**那不是空图片被拒的证据，恰恰相反：它证明空文件从来没有变成过 `image`。**
这也是这份报告里唯一能拿到反馈的情形——而它靠的是撞上另一条无关规则。

## 3. 根因

**根因类型**：`logic`（条件判定把两种不同的输入状态合并成同一类）

**根因描述**：表单里"图片"其实是两个不同的东西——文件输入框 `imageFile`（新上传的文件）和一个隐藏域
`image`（该词条当前图片的文件名）。`parseForm.ts:108` 判断"用户有没有传新图"时，用了
`upload.size > 0` 这个**比"有没有选文件"更严**的条件。0 字节文件因此被判成"没选文件"，
于是 `image` 变量留空、旧图名被回填，整个流程按"这次没动图片"继续走。

而系统里所有关于"图片是否合法"的校验，都建立在"`parsed.image` 不为 null"这个前提上
（`writeback.ts:127` 的守卫、`saveSubmit.ts:25` 的文案、`save.ts:27` 的反馈通道）。前提被上游悄悄破坏，
下游整条校验链就集体失效——**没有报错，是因为没人走到报错那一步**。

**是否有多个根因**：主根因是上面这一处。**次根因**是结构性的：上传解析逻辑在两条路径上各写一份
（`parseForm.ts:106-115` 与 `api/save.ts:67-71`），判定规则不一致（一个有 `size > 0`，一个没有）。
主根因修好后两路径行为就一致了，但**不一致的可能性**还在——这是方案 C 针对的问题。

## 4. 影响面

- **影响范围**：不止报告场景。凡"选了文件但 `size === 0`"的输入都静默。实践中 0 字节文件是最主要的
  情形（下载失败的空壳、占位文件、误选）。**新建页 `/admin/new/{kind}` 与编辑页同样受影响**，
  5 种 kind 全在内（都走 `parseForm` → `saveSubmit`）。经 API 的客户端不受影响。
- **潜在受害模块**：`removeImage`（勾选移除图片）分支同样依赖这次解析的结果——当用户**同时**勾选
  "移除图片"又选了个 0 字节文件时，走的是 `removeImage` 路径（`:88` 跳过 image 字段），
  与本次根因不冲突，但两条路径的交互值得在修复时顺手确认一次。
- **数据完整性风险**：**无损坏**。旧图保留、词条字段不被破坏、不产生脏工作区。
  但有两处**轻微的副作用**，与报告"多了一条提交"直接相关：
  1. `toRawEntry` 会把 `updatedAt` 刷成今天（`content/sample-phospholipid.md` 原为 `2026-09-18`），
     于是这次"什么都没改"的保存**真的改了文件**并留下一条提交——词条的"最后更新日期"被无意义地改写。
  2. 即便内容逐字节未变，`writeback.ts:187` 的 `git commit --allow-empty` 也会留下一条**空提交**。
     这是刻意设计（记录"发生过一次保存"），不是本 issue 的根因，但要知道"多一条提交"由此而来。
- **严重程度复核**：**维持 P3**。理由：无数据丢失、无安全影响、旧图保留本身不算坏结果；
  真正的问题是"用户拿不到任何反馈"（可能以为图片换了），外加一条幽灵提交/幽灵 `updatedAt`。
  频率低（用户很少主动选 0 字节文件）、影响面窄，不够 P2。但如果将来加"批量上传"或放宽 `size` 判定，
  这里的静默会被放大——修复时应把"两路径一致"写成断言（见测试计划 B.6）。

## 5. 修复方案

### 方案 A：让"选了文件"就交给 `writeback.ts` 判定（推荐）

- **做什么**：改 `src/admin/parseForm.ts:108`，去掉多余的 `&& upload.size > 0`：

  ```diff
  -if (upload !== null && typeof upload !== 'string' && upload.name !== '' && upload.size > 0) {
  +if (upload !== null && typeof upload !== 'string' && upload.name !== '') {
  ```

  这样 0 字节文件会作为 `upload` 传给 `saveEntry`，撞上 `writeback.ts:129` → 415 `bad_image`
  → `saveSubmit.ts:25` 的既有文案 → `save.ts:27` 的 flash 通道 → 跳回编辑页显示
  `Images must be png, jpg, jpeg, webp or gif, lowercase only, with one extension, and not empty.`
- **优点**：**只改 1 行**；把"图片合不合法"的判定权还给唯一权威 `writeback.ts`（它本来就有这条校验，
  只是够不着）；HTML 与 API 两路径**行为自动一致**；复用已存在的文案与 flash 通道，
  不新增任何错误码或提示机制；`bad_image` 从死代码变活。拒绝发生在 `preHead`（`:159`）之前，
  所以**不落盘、不产生提交**，旧图完好。
- **缺点 / 风险**：`ParsedForm.image` 的语义从"有效上传"变成"用户选中的文件"，
  读取它的地方要理解这个变化（该函数名叫 `parseSaveForm`，职责本就是"解析表单"而非"校验图片"，
  语义其实更正确）。已确认 `parsed.image` 全仓库只有一个消费方（`saveSubmit.ts:59`），
  所以无其他调用点受影响。`upload.name !== ''` 保留：浏览器在"未选文件"时发的是空文件名，
  必须继续走 `else`，否则会把"没选文件"误判成非法上传。
- **影响面**：只改 `src/admin/parseForm.ts` 1 行。行为变化仅一处：0 字节上传从"静默成功"
  变成"拒绝并提示"。API 路径行为不变（它本来就拒绝）。

### 方案 B：在 `parseForm` 里就地返回字段错误

- **做什么**：在 `parseForm.ts:108` 检测到"选了文件但 `size === 0`"时返回 `{ error: 'image' }`，
  由 `saveSubmit.ts` 把它映射成字段错误。
- **优点**：无效文件不进 `saveEntry`，表单层自己就把问题挡住。
- **缺点 / 风险**：`saveSubmit.ts:45` 目前把任何 `{ error }` 一律归为 `unreadable`
  → `save.ts:25` 返回**裸 400 `Bad request`**。要给出好提示就必须同时给 `parsed` 加错误码体系、
  改 `saveSubmit` 的映射——这正是 P0 issue 里"方案 D 未做"的同一个老毛病（验收标准 #9 至今未满足）。
  而且它与 API 路径**仍然不一致**（API 走 `writeback` 校验），等于把分叉保留下来。
- **影响面**：`parseForm.ts` + `saveSubmit.ts`（可能还要 `save.ts`），改动面反而更大。

### 方案 C：统一两条路径的上传解析

- **做什么**：抽出共用的上传读取函数（如 `src/admin/upload.ts` 的 `readImageUpload(form, fieldName)`），
  判定规则只写一份，`parseForm.ts` 与 `api/save.ts:67-71` 都调它。
- **优点**：根治"两条路径各写一份判定、可能再次分叉"这个**次根因**；以后调整图片规则只改一处。
- **缺点 / 风险**：改动面最大（新增模块 + 改 2 个调用方）；API 路径当前**行为正确**，
  为了统一去动它引入回归风险；当下两路径的实际差异只有这一处，收益不抵成本。
- **影响面**：新增 1 个模块 + 改 2 个调用方 + 相关测试。

### 推荐方案

**推荐方案 A**，理由：**改动范围最小**（1 行）、**根因最直接**（就是那个多余的 `size > 0` 判定，
不绕道）、**副作用最少**（只把 0 字节从"静默成功"改成"拒绝并提示"，其余一切不变），
且顺带拿到方案 C 最想要的那部分结构收益——HTML 与 API 两路径都走 `writeback.ts` 的同一守卫，
**行为上真正一致**。

方案 B 会把错误退化成裸 400（复现已知老毛病），不选。方案 C 方向正确但收益不抵风险，
建议留作将来真的出现第二处不一致时的重构，本次不做。

### 需要修改的文件（方案 A）

- 业务代码：**`src/admin/parseForm.ts`（1 行）**
- 测试：`tests/admin/saveSubmit.test.ts`（新增用例，复用现有 `makeWorld` 夹具，无需新夹具）
- 文档：新增本 issue 的 `*-fix-note.md`；修复后回写本分析并同步游标

## 6. 回归测试计划

**A. 单元 / 集成层**（`tests/admin/saveSubmit.test.ts`，复用 `tests/git-world.ts` 的 `makeWorld`）
1. **0 字节 png + 有 hidden image（编辑场景）→ `rejected`**，`errors.form` 含 `not empty` 与 `png, jpg`（本 issue 主用例）
2. **0 字节 png + 无 hidden image（新建场景）→ 同样 `rejected`**（证明不依赖隐藏域也能拒）
3. **成对的负向保护：未选文件 + 有 hidden image → 仍 `saved`、旧图保留**
   （证明正常路径没被改坏；这条与用例 1 必须一起存在）
4. **0 字节被拒时：`world.commits()` 不变、`world.dirty() === ''`、原图片文件仍在**
   （证明"不落盘、不产生提交、不刷 `updatedAt`"——直接对应报告的两个现象）
5. 与现有"图片扩展名非法 → 拒绝"（`saveSubmit.test.ts` 已有）并列，凑齐 `bad_image` 的触发面
   （空文件 / 非法扩展名 / 双后缀）

**B. 路径一致性**
6. **把"两条路径一致"写成断言**：同一个 0 字节文件，HTML 路径（`submitSave`）与 API 路径
   （`saveEntry` 直调）都必须得到 `bad_image`——防止将来再次分叉

**C. 真实 HTTP 验证**（阶段 3 执行；表单类改动按你的要求必须有真实 HTTP 证据）
7. `npm run dev` + `curl -F` 构造 multipart（`imageFile` 为 0 字节、带 `_csrf` 与有效会话 cookie）→
   断言 **303 跳回编辑页**、页面含 `…and not empty.`、`git log --oneline -1` **无新提交**、
   `git status --porcelain` 干净、原图片文件与 mtime 未变
8. **对照组**：同一命令换成合法 PNG → 断言保存成功（证明 0 字节被拒不是表单整体坏了）
9. **新建页复核**：`/admin/new/molecule` 同样跑一次，确认新建路径也有反馈

**D. 负向对照**
10. 回退 `parseForm.ts:108` 的那一处改动 → 用例 1/2/4/6 必须**变红**（证明测试不是假守卫）

**E. 回归面**
11. `npm test` 全量（应无既有用例变红）、`npm run typecheck`、`npm run build`、`npm run check:samples`
