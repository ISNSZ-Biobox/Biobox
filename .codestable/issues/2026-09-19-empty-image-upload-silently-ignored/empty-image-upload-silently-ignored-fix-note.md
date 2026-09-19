---
doc_type: issue-fix-note
issue: 2026-09-19-empty-image-upload-silently-ignored
status: fixed
severity: P3
tags: [admin, image, edge-case, form]
---

# 上传 0 字节图片被静默忽略：修复记录

## 修复

**改动 1 处**，位于 `src/admin/parseForm.ts:111`——去掉判定条件里多余的 `&& upload.size > 0`：

```diff
- if (upload !== null && typeof upload !== 'string' && upload.name !== '' && upload.size > 0) {
+ if (upload !== null && typeof upload !== 'string' && upload.name !== '') {
```

**为什么这一行就是全部**：表单里"图片"是两个东西——文件输入框 `imageFile`（新上传的文件）和隐藏域
`image`（词条当前图片名）。旧判定问的是"有没有一个**非空**文件"，比"用户到底选没选文件"更严，
于是 0 字节文件被判成"没选文件"，`image` 变量留空、旧图名被回填，整个流程按"这次没动图片"继续走。

而系统里所有图片校验都建立在"`parsed.image` 不为 null"这个前提上：
`saveSubmit.ts:59` 据此决定要不要构造图片、`writeback.ts:127` 的
`if (draft.image !== null)` 是**所有**图片校验（含空文件检查）的外层守卫、
`saveSubmit.ts:25` 的用户文案、`save.ts:27` 的 flash 通道，全都在这个前提后面。
前提被上游悄悄破坏，整条链集体失效——**没有报错，是因为没人走到报错那一步**。

去掉 `size > 0` 后，空文件会被如实当作"用户选了一个文件"交给 `saveEntry`，
撞上 `writeback.ts:129` 的 `bytes.byteLength === 0` → 415 `bad_image`
→ 复用**早已写好**的文案（`saveSubmit.ts:25`，其中明确含 `and not empty.`）
→ 经既有 flash 通道显示给用户。

保留 `upload.name !== ''`：浏览器在"未选文件"时发的是空文件名，必须继续走 `else` 分支。

## 证据

### 修复前后的输入解析（只读探针，未改仓库代码）

直接调用 `parseSaveForm` 构造 5 种输入，探针放在会话临时目录：

| 输入 | 修复前 | 修复后 |
|---|---|---|
| ① 0 字节 png，有 hidden image | `image = null`（视为没上传）`fields.image = "sample-phospholipid.png"` | **`image = empty.png 0B`** `fields.image = null` |
| ② 70 字节 png，有 hidden image | `image = ok.png 70B` | `image = ok.png 70B`（不变） |
| ③ 0 字节 png，无 hidden image | `image = null`（视为没上传） | **`image = empty.png 0B`** |
| ④ 70 字节 png，无 hidden image | `image = ok.png 70B` | `image = ok.png 70B`（不变） |
| ⑤ **完全没选文件**，有 hidden image | `image = null` `fields.image = "…png"` | `image = null` `fields.image = "…png"`（**不变**） |

修复前 ① 与 ⑤ 输出**逐字节相同**——这就是"0 字节被当成没上传"的直接证据。
修复后 ①③ 变成上传、⑤ 仍正确地判为"没选文件"，**正常路径没有被改动**。

### 真实 HTTP 验证（隔离副本 + 本地 bare 假远端）

真仓库 `origin` 指向真实 GitHub 仓库，保存成功会真的 push，因此验证全部在**隔离副本**中进行
（`$TMPDIR` 下，与仓库无关）：`rsync` 出一份副本、软链 `node_modules`、`git init` 后接一个
**本地 bare 假远端**；会话是自造的（`sessions.json` 的 `tokenHash = sha256(已知 token)`，
免去口令）。dev server 跑在该副本内（已核实进程 cwd 确为副本目录），端口 4399，验证后已停止、端口已释放。

| 用例 | 请求 | 结果 |
|---|---|---|
| **1. 0 字节图片**（issue 的复现步骤） | 完整合法 molecule 表单 + `imageFile` 为 0 字节 | **HTTP 303** → `/admin/edit/molecule/sample-phospholipid?resume=…`；页面出现 `Images must be png, jpg, jpeg, webp or gif, lowercase only, with one extension, and not empty.` |
| 1a. 是否留痕 | — | 提交数 **1 → 1**（**无新提交**）；工作区 `porcelain` **空**；图片 sha256 **未变**；词条 sha256 **未变** |
| **2. 合法 PNG**（对照组） | 同一表单，`imageFile` 为 70 字节合法 png | **HTTP 303** → `/admin/edit/molecule/sample-phospholipid`（**无 resume**）；提交数 1 → 2（`content(molecule/sample-phospholipid): update by david`）；图片 sha 已变；工作区干净；假远端已收到 |
| **3. 新建页 0 字节** | `/admin/new/molecule` 表单 + 0 字节 | **HTTP 303** → `/admin/new/molecule?resume=…`；词条**未落盘**；提交数未变 |
| **4. API + 0 字节** | `POST /admin/api/save`（带 `x-requested-with` 头 + `payload` + 0 字节 `image`） | **HTTP 415** `{"ok":false,"code":"bad_image"}`；提交数不变；工作区空；图片与词条 sha256 均未变 |
| **5. API + 合法图片**（API 对照组） | 同一端点，70 字节合法 png | **HTTP 200** `{"ok":true,"action":"update","slug":"sample-phospholipid",…}`；提交数 +1 |
| **6. HTML 表单的其余拒绝面** | 超 1MB / 大写扩展名 / 双后缀 / 非法扩展名 / 无扩展名 / 空文件，各一次 | 全部 **HTTP 303** 被拒，且**文案正确区分**：超 1MB → `The image is larger than 1 MB.`；其余五种 → `Images must be png, jpg, jpeg, webp or gif, lowercase only, with one extension, and not empty.` |
| 6a. 6 次拒绝后是否留痕 | — | 提交数**未变**；工作区 `porcelain` **空**；原图 sha256 **未变**；`public/images/` 仍是原来那 2 个文件（**未产生任何新图片文件**） |

报告的两个现象都消失了：**用户拿到明确提示**，**不再产生那一条提交**；
对照组（HTML 与 API 各一条）证明正常的图片上传/保存链路完好。
**两条路径行为一致**由用例 1/4 与 2/5 分别证实：同一个 0 字节文件，HTML 与 API 都拒绝；
同一个合法 png，两条路都保存成功。

> 备注：curl 首轮全部 403 `Cross-site POST form submissions are forbidden`——Astro 的
> `security.checkOrigin` 默认开启，POST 必须带 `Origin` 头，非浏览器客户端要显式加。
> 这条坑此前已踩过两次但没沉淀（见"后续"第 3 点）。

### 自动化测试与静态检查（真仓库）

新增 6 个用例，位于 `tests/admin/saveSubmit.test.ts`（复用现有 `makeWorld` 夹具，未引入新夹具）：

1. 编辑时上传 0 字节 → **拒绝**且文案含 `not empty`，**不落盘、不产生提交、旧图原样保留**
2. 新建时上传 0 字节 → 同样拒绝（不依赖 `image` 隐藏域）且词条未落盘
3. **成对保护**：没选文件时仍正常保存、旧图保留（防止修复把正常路径也当非法）
4. `bad_image` 的**完整触发面**：空文件 / 非法扩展名 / 大写扩展名 / 双后缀 / 无扩展名，五种都被拒且都不落盘
5. 超过 1 MB → 仍然被拒（`image_too_large`），文案为 `The image is larger than 1 MB.`，不落盘不提交
6. **两路径一致**：同一个 0 字节文件，HTML 表单路径（`submitSave`）与 API 路径（`saveEntry`）都必须 `bad_image`

- **负向对照**：把 `parseForm.ts` 临时改回 `size > 0` → **恰好 4 个用例变红**
  （用例 1、2、4、6，报错为 `expected 'saved' to be 'rejected'`，即静默成功回来了），
  而**成对保护用例 3 与 1MB 用例 5 在两种状态下都绿**——说明守卫是真的，
  且这两条守的是正常路径与既有规则、没有被过拟合。
- `npm test` → **282 passed / 17 files**（修复前 276 + 新增 6）
- `npm run typecheck` → 通过
- `npm run build` → 通过
- `npm run check:samples` → 通过
- `git diff --check` → clean

## 范围核对

- **业务代码改动**：仅 `src/admin/parseForm.ts` 1 处判定条件（另有 4 行注释说明为什么判定权不在这里）。
- **未改动**（严格按分析声明的范围）：`src/server/writeback.ts` 的图片校验与 `bad_image` 守卫、
  `src/admin/saveSubmit.ts` 的错误映射与文案、`src/pages/admin/save.ts` 的 flash 通道、
  `src/pages/admin/api/save.ts` 的 API 上传解析、`EntryForm.astro`、以及另外两个 issue 的任何文件。
- **未引入新抽象**：没有新增模块、接口或模式；没有按"方案 C"去统一两条路径的上传解析。
- **未做的顺手改动**：见下面"顺手发现"，都只登记不改。
- **提交方式**：本 issue 的改动以**独立 scoped commit** 提交，**未 push**。
- **真仓库零写入**：验证用的 dev server 跑在隔离副本内，真仓库 `content/`、`public/images/`、
  `data/`、`HEAD` 全部零改动（已核实 `data/sessions.json` 的 mtime 早于本次验证，
  且自造 token 不在其中）。

## 顺手发现（均不在本次修复范围，只登记不改）

> 顺手发现 1：`src/server/writeback.ts:187` 的 `git commit --allow-empty` 意味着即便一次保存
> 内容逐字节未变，也会留下一条**空提交**。这是刻意设计（记录"发生过一次保存"），不是缺陷，
> 但它与本次 bug 叠加时放大了现象——报告里"多了一条提交"即由此而来。若将来希望"无变化不提交"，
> 需先明确"什么才算变化"（`updatedAt` 会被刷成今天，所以实际上几乎总有变化）。

> 顺手发现 2：`src/server/writeback.ts` 的 `toRawEntry` 会把 `updatedAt` 刷成今天，
> 因此任何一次保存（包括什么都没改的保存）都会改写词条文件的"最后更新日期"。
> 本次 bug 下这造成"用户以为没改，日期却被刷新"。属既有设计，非本 issue 根因。

> 顺手发现 3：上传解析逻辑在两条路径上各写一份——`src/admin/parseForm.ts:106-116`（含 `name`/`size` 判定）
> 与 `src/pages/admin/api/save.ts:67-71`（只有 `typeof` 判定）。本次修复让两路径**行为**一致了，
> 但"判定规则写了两份"这个**结构**问题还在，将来仍有再次分叉的可能。这正是分析里"方案 C"
> （抽共用 `readImageUpload`）针对的问题，本次按"改动最小化"未做。

> 顺手发现 4：`src/admin/parseForm.ts:88` 的 `removeImage` 分支会跳过 `image`/`imageAlt`/`caption` 三字段。
> 本轮已确认它与本次修复不冲突（勾选移除图片时走的是另一条路），但"同时勾选移除图片又选了个空文件"
> 这个组合没有测试覆盖，属既有边界，本次未扩面。

## 后续

1. **验证已完成**，`report + analysis + fix-note` 三件套齐全。
2. **报告前置元数据不一致（未处理，需 owner 决定）**：`empty-image-upload-silently-ignored-report.md`
   的 frontmatter 仍是 `status: draft`，而 `cs-issue-analyze` / `cs-issue-fix` 的启动检查都要求
   `status: confirmed`。报告正文 5 节完整、复现率 100%，内容上够格；我在阶段 2 已就此问过 owner，
   至今未获答复，**因此没有擅自改动**。分析文档 `status` 已按本次确认置为 `confirmed`。
3. **值得沉淀但未沉淀的坑**：Astro 的 `security.checkOrigin` 默认开启，对 POST 要求 `Origin` 头，
   非浏览器客户端（curl / 脚本）必须显式带，否则 403 `Cross-site POST form submissions are forbidden`。
   本次真实 HTTP 验证首轮即被它拦下。这条坑此前**已踩过两次**却没进 `lessons/`，
   建议尽快沉淀，否则还会再踩。
