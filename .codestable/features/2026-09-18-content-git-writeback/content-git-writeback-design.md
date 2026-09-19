---
doc_type: feature-design
feature: 2026-09-18-content-git-writeback
status: approved
summary: 新增内容写回通路：Entry 序列化器、git 层（execFile）、带互斥的写回服务（校验 → 原子写 → 提交 → 推送 → 回滚）与 POST /admin/api/save 端点，满足 DEC-5 的 8 步流程与错误码。
tags: [writeback, git, concurrency, admin, serializer]
epic: biobox-foundation
item: ITEM-5
---

# ITEM-5 · content-git-writeback 设计

## 0. 概念与术语

| 术语 | 定义 | 归属 |
|---|---|---|
| **草稿 Draft** | 客户端提交的原始字段集合，尚未校验、尚未归一化 | 新增 |
| **序列化器** | 把校验后的 `Entry` 还原成 `content/{kind}/{slug}.md` 文本 | 新增 |
| **git 层** | 对 git 命令的薄封装：提交、推送、rebase、回滚，全部经 `execFile` 无 shell | 新增 |
| **写回服务** | 编排 8 步流程、持有互斥、负责回滚的唯一入口 | 新增 |
| **临界区** | 步骤 4–6（写文件 + 提交 + 推送）全程互斥；DEC-5 原文 | 沿用 |
| **保存意图 intent** | `create` \| `update`，由调用入口声明 | **新增（见 §4 Q2）** |
| **回滚 rollback** | 撤销本次保存对工作区与本地历史的全部影响，使目标文件回到 HEAD 状态 | 沿用 DEC-5「回滚工作区改动」 |

已有并复用、**不重新实现**：`validateEntry`（`src/content-engine/entry.ts:211`）、`loadTaxonomy`（`src/content-engine/reference.ts:52`）、`writeFileAtomic`（`src/server/atomic.ts:5`）、`currentSession` / `hasCsrfHeader` / `jsonBadRequest` / `jsonUnauthorized`（`src/server/session.ts`）、`rebuildIndex`（`src/server/search.ts:26`）。

## 1. 范围与复杂度档位

**做**

1. `serializeEntry`：`Entry` → `.md` 文本（YAML frontmatter + 固定顺序正文块）。
2. git 层：`execFile('git', args)`，无 shell；提交、推送、`pull --rebase`、rebase 中止、回滚。
3. 写回服务：DEC-5 的 8 步流程 + 临界区互斥 + 失败回滚。
4. `POST /admin/api/save`：鉴权 → CSRF → 交给写回服务。
5. 图片落盘：`public/images/{slug}.{ext}`（见 §4 Q1）。
6. 测试：临时 git 仓库 + **本地 bare 仓库充当远端**的 fixture；串行 N 次、并发 N 次。

**明确不做**

- 删除词条、改名、批量改值（DEC-3/DEC-12 已列为非目标）。
- 冲突自动解：一律回滚 + 409（DEC-5）。
- 真实远端凭据配置与首次推送（属 ITEM-9；ITEM-5 只要求「可达远端」这个外部依赖）。
- 表单 UI 与 5 类表单字段呈现（属 ITEM-6）。
- 索引重建的**实现**（属 ITEM-7，已交付）；本子项只是它的调用方。

**复杂度档位：高。** 触碰信任边界（写权限）、并发语义（互斥与串行化）、以及**不可恢复的代码外副作用**（git 提交与推送）。按 `cs-feat` 的风险表，这三项都各自要求对应保障，且必须有一次独立 change review。

## 2. 设计

### 2.1 名词层

#### `src/content-engine/serialize.ts`（新增）

**现状**：不存在。读取侧是 `splitEntryFile`（`frontmatter.ts:12`，用 `yaml` 包解析）+ `parseBodyBlocks`（`frontmatter.ts:45`）。`validateEntry` 返回的 `Entry` 是归一化视图，**原始 frontmatter 已被丢弃**（`RawEntry.frontmatter` 不再可达），所以写回必须从 `Entry` 的离散字段重建 YAML。

**变化**：新增

```ts
export function renderBody(kind: Kind, blocks: Record<string, string>): string
export function serializeEntry(entry: Entry): string
```

- `renderBody` 也被写回服务的步骤 3d 使用：把草稿的 `blocks` 渲染成正文文本，再连同 frontmatter 组装成 `RawEntry` 交给 `validateEntry`。**排序权威只有一处**——`BODY_BLOCKS`（`types.ts:32`），`renderBody` 是它唯一的渲染实现，`serializeEntry` 复用同一函数，避免两处排序逻辑漂移。
- 字段顺序按 `types.ts` 的 `ALLOWED_FIELDS` 顺序输出，与既有 `sample-*.md` 一致，使 diff 最小。
- 可空字段（`image`/`imageAlt`/`caption`/`subtype`）**仅在非 null 时输出**，全空时不写空行。
- 正文块按 `BODY_BLOCKS[kind]`（`types.ts:32`）顺序渲染为 `## <name>\n\n<text>`；`resource` 无正文块。
- 由 `yaml` 包的 `stringify` 产出 frontmatter（与读取侧同一个包，避免两种 YAML 方言）。
- **不负责校验**：调用方必须传入已通过 `validateEntry` 的 `Entry`。

**关键性质（本设计的核心不变量）**：往返一致 —— 对任意合法 `Entry e`，
`validateEntry(split(serializeEntry(e)), reference)` 得到的 `Entry` 与 `e` 逐字段相等。

#### `src/server/git.ts`（新增）

**现状**：全仓库零 git 集成，无 `child_process` 使用，无 git 库依赖。

**变化**：新增薄封装，全部走 `execFile('git', args, { cwd, env, timeout })`。

```ts
export interface GitResult { ok: boolean; stdout: string; stderr: string }
export async function git(args: string[], cwd: string): Promise<GitResult>
export async function headOf(cwd: string): Promise<string>
export async function pushWithRetry(cwd: string): Promise<'pushed' | 'conflict'>
export async function rollback(cwd: string, toHead: string, restore: RestorePlan): Promise<void>
export async function abortRebase(cwd: string): Promise<void>
```

- **无 shell**：`execFile` 传参数数组，杜绝命令注入（DEC-12 的路径白名单之外的第二道保险）。
- **环境固定**：`GIT_TERMINAL_PROMPT=0`（推送需要凭据时立即失败，**绝不允许请求挂死**）、`GIT_ASKPASS=echo`、`LC_ALL=C`（错误信息可比对）。每条命令 `timeout` 30s。
- `pushWithRetry` 的语义严格照 DEC-5：`push` 失败 → `pull --rebase` → 再 `push` 一次；任何一步失败返回 `conflict`（调用方负责回滚 + 409）。**恰好重试一次。**

#### `src/server/writeback.ts`（新增）

**变化**：新增

```ts
export interface SaveDraft {
  kind: Kind;
  intent: 'create' | 'update';
  fields: Record<string, unknown>;   // DEC-2 客户端可填字段
  blocks: Record<string, string>;    // 正文块
  image: UploadedImage | null;       // 见 §4 Q1
}

export type SaveOutcome =
  | { ok: true; action: 'create' | 'update'; slug: string }
  | { ok: false; status: number; code: string; field?: string };

export async function saveEntry(
  draft: SaveDraft,
  actor: string,
  roots: { repoRoot: string; contentRoot: string; imagesRoot: string },
): Promise<SaveOutcome>

export function withWriteLock<T>(task: () => Promise<T>): Promise<T>
```

`roots` 参数是**唯一的注入缝**：生产传真实目录，测试传临时仓库。与 ITEM-7 的 `rebuildIndex(loader?)` 同一种做法。

**互斥实现**（单实例部署下足够）：

```ts
let tail: Promise<unknown> = Promise.resolve();
export function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(() => task(), () => task());
  tail = run.then(() => undefined, () => undefined);
  return run;
}
```

前一个任务无论成功或抛错都释放锁（第二个回调），后续请求不会因为前一个失败而被卡住。

### 2.2 编排层

```
POST /admin/api/save
┌─ 锁外 ────────────────────────────────────────────────┐
│ 1 鉴权 currentSession()      失败 → 401 unauthenticated│
│ 2 CSRF hasCsrfHeader()       失败 → 400 missing_csrf   │
└───────────────────────────────────────────────────────┘
┌─ 临界区（withWriteLock，全程互斥）──────────────────────┐
│ 3 校验 + 归一化                                        │
│   3a 计算 slug / 路径，越界即拒（DEC-12 白名单）        │
│   3b 意图检查：create 且文件存在 → 400 slug_taken       │
│                update 且文件不存在 → 404 entry_not_found│
│   3c 图片：扩展名不在集合 → 415；>1MB → 413             │
│   3d 组装 RawEntry（正文由 blocks 按 BODY_BLOCKS 渲染）  │
│      validateEntry(raw, loadTaxonomy(contentRoot))     │
│      抛错 → 400 invalid_field（带 .field）              │
│   3e 快照：preHead = headOf()；previousContent /        │
│      previousImage = 读原文（不存在记 null）            │
│ 4 原子写：writeFileAtomic(md 路径)；图片同法            │
│ 5 git add <md> [<image>] + commit                       │
│   信息模板：content({kind}/{slug}): create|update by {actor} │
│ 6 push；失败 → pull --rebase → 再 push                  │
│   仍失败 → abortRebase → rollback(preHead) → 409        │
│           push_conflict                                 │
└───────────────────────────────────────────────────────┘
┌─ 锁外 ────────────────────────────────────────────────┐
│ 7 rebuildIndex()（同步，ITEM-7）                       │
│ 8 返回 { ok: true, action, slug }                      │
└───────────────────────────────────────────────────────┘
```

**流程级约束**

1. **校验先于任何写入**：步骤 3 全部失败路径都不得触碰文件系统（DEC-5「不落盘」）。
2. **步骤 4–6 是唯一临界区**：3 也在锁内是刻意的——意图检查与写入必须原子，否则两个并发 create 会同时通过"文件不存在"检查。
3. **回滚只碰本次涉及的文件与本次提交**：`abortRebase`（若在 rebase 中）→ `git reset --mixed <preHead>`（只退本地 HEAD，不动工作区其他人的改动）→ 按 `previousContent` 还原目标文件；新建则删除该文件。**不使用 `git reset --hard`**，避免摧毁同仓库内他人未提交的工作。
4. **回滚后 `git status` 必须干净**（契约验收原文）。前提：目标文件在保存前是干净的——生产环境满足；这条假设写进 §4 Q3。
5. **失败矩阵**：步骤 4/5 出错 → 同样走 `rollback`，返回 500（错误码 `write_failed`）。步骤 6 出错 → 409。

### 2.3 挂载点

| 位置 | 动作 | 删了它 feature 还在吗 |
|---|---|---|
| `src/pages/admin/api/save.ts` | `export const POST: APIRoute`，鉴权 + CSRF 后调 `saveEntry` | **不在** —— 唯一的对外入口 |
| `src/content-engine/serialize.ts` | 被 `writeback.ts` 调用 | **不在** —— 无写回文本 |
| `src/server/git.ts` | 被 `writeback.ts` 调用 | **不在** —— 无提交与推送 |
| `src/server/writeback.ts` | 端点调它 | **不在** —— 编排消失 |
| `src/server/search.ts:rebuildIndex` | 被 `writeback.ts` 步骤 7 调用 | 在 —— 它是 ITEM-7 的交付物，本子项只是调用方 |

### 2.4 微重构

**无。** 本子项全部是新增文件；既有文件只加一个 import 级别的调用，不改结构。

### 2.5 错误码映射（DEC-5 原文）

| 状态 | code | 触发 |
|---|---|---|
| 400 | `invalid_field` | 校验失败；**含 `slug_taken`**（附 `field: 'slug'`） |
| 400 | `missing_csrf` | 缺 `x-requested-with: biobox-admin` |
| 401 | `unauthenticated` | 会话无效 |
| 404 | `entry_not_found` | update 意图但文件不存在 |
| 409 | `push_conflict` | 推送失败且重试一次仍失败（含远端不可达） |
| 413 | `image_too_large` | 图片 > 1MB |
| 415 | `bad_image` | 扩展名不在 `png/jpg/jpeg/webp/gif`（含大写与双后缀） |

### 2.6 实现期补充决定（已回填本 doc）

以下五项是 §2.1/§2.2 未写明、实现时确定并已落地的细节：

1. **`UploadedImage` 的定义**：`{ fileName: string; bytes: Uint8Array }`。客户端文件名**仅用于取扩展名**，
   落盘名一律为 `{slug}.{ext}`（DEC-12）。
2. **图片扩展名判定 = 文件名恰好含一个点 + 点后 ∈ `IMAGE_EXTENSIONS`**。用"恰好一个点"而非"取最后一个点之后"，
   是因为后者会放过 DEC-2 明确要拒的 `.png.jpg` 双后缀。
3. **`SaveRoots.rebuild?: () => void` 测试注入缝**，默认值即 `rebuildIndex()`。
   生产行为与 DEC-4 完全一致（无参调用）；缝的存在只为让"保存后可搜索"能被真实断言，
   与 `roots` 的注入动机同源。
4. **提交带 `--allow-empty`**。内容未变化时 `git commit` 会失败（组员打开即保存、什么都没改 → 500），
   而 ITEM-5 验收要求"同一 slug 串行写 N 次得到 N 条提交"。`--allow-empty` 让该不变量无条件成立，
   且提交信息仍严格走模板。
5. **二进制支持**（连带放宽两处既有类型，均为类型级、无行为变化）：
   - `src/server/atomic.ts` 的 `writeFileAtomic(contents: string | Uint8Array)`——Node 对 TypedArray
     忽略 encoding，字节原样落盘；
   - `src/server/git.ts` 的 `RestorePlan.previous: string | Uint8Array | null`——图片回滚需要按字节还原。

## 3. 关键场景清单（契约验收逐条落地为可验证行为）

| # | 场景 | 证据形式 |
|---|---|---|
| 1 | 保存后仓库出现一个符合模板的提交 | 集成测试：读 `git log -1 --format=%s` 比对模板串 |
| 2 | 新建走 `create`、修改走 `update` | 集成测试：同一 slug 先 create 后 update，各查一次提交信息 |
| 3 | create 且 slug 已占用 → 400 `slug_taken` 且原文件未被改动 | 单测：文件字节前后相等 + 无新提交 |
| 4 | slug 占用检查**跨 kind**（全局唯一） | 单测：`molecule/sample-x` 存在时，create 到 `concept` 同 slug 仍 400 |
| 5 | update 且 slug 不存在 → 404 `entry_not_found` | 单测 |
| 6 | 远端不可达 → 明确失败且 `git status` 干净、无残留提交 | 集成测试：删掉 bare 远端后保存，断言 409 + 干净 + `HEAD` 回到 preHead |
| 7 | 外部 clone 先推同一文件 → 409 且不自动解冲突 | 集成测试：两个 clone 改同一 slug，先推后者，前者保存 → 409，且文件内容仍是**本侧原值** |
| 8 | 同一 slug 串行写 N 次 → N 条提交 | 集成测试：串行 5 次，`git rev-list --count` 增加 5 |
| 9 | 并发写同一 slug 的 N 个请求全部成功 → N 条提交，无 500、无脏工作区、文件可解析 | 集成测试：`Promise.all` 10 个不同内容的保存，断言全 200、10 条提交、`git status` 干净、最终文件可被 `loadRepository` 解析 |
| 10 | 保存后索引立即更新 | 集成测试：保存新 slug 后 `searchEntries(新标题片段)` 立即命中 |
| 11 | 鉴权与 CSRF 分流 | 单测：无 cookie → 401；有会话无 CSRF 头 → 400 |
| 12 | 校验失败不落盘 | 单测：非法字段 → 400 且文件不存在/未变更 |
| 13 | 路径白名单（防穿越） | 单测：`slug` 为 `../evil`、`a/b`、超 60 字符均被拒 |
| 14 | 序列化往返一致 | 单测：对 5 类真实 `sample-*` 各做一次 `Entry → md → Entry` 全等 |

**反向核对项**：测试代码不得进入 `src/`；不引入 git 库依赖（只用 `node:child_process`）；不新增运行时依赖；镜像与 Node 大版本不变；未改 `tokens.css`、设计语言、`search.ts` 的排序语义、`admin` 既有三个端点。

## 4. 需要 owner 拍板的三件事

### Q1：图片上传归 ITEM-5 还是延后？

**事实**：DEC-5 的错误码表含 `413 image_too_large` / `415 bad_image`，DEC-12 有「不产生孤儿图片」条款，DEC-2 定义了 `public/images/{slug}.{ext}` 与扩展名白名单——这些都指向图片由保存通路写入。**但 ITEM-5 的「可交付」清单里没有图片。**

**推荐：做进 ITEM-5。** 理由：413/415 是契约明文要求的错误码，不做则契约不可验收；且图片与 `image`/`imageAlt` 字段的耦合校验（有 image 必须有 imageAlt）与 .md 是同一次原子写，拆到 ITEM-6 会让"保存"出现两次落盘。

**代价**：端点要支持 multipart，测试量增加；DEC-12 的"无孤儿图片"在"编辑时删掉图片"这条路径上仍不成立（旧图残留），我会把它记为已知限制而不是悄悄忽略。

### Q2：`intent` 要不要作为显式入参？（这是契约内部矛盾，我倾向必须加）

**事实**：DEC-5 第 198 行写「新建 vs 修改（服务端按文件是否存在判定，**客户端不必声明**）」；但同段第 199、201 行要求「新建时 slug 已被占用 → 400 `slug_taken`」「编辑入口传入的 slug 不存在 → 404 `entry_not_found`」。**纯按存在性推断时这两条无法实现**：编辑一个不存在的 slug 会被判为"新建"并成功保存，永远返回不了 404；而"新建时占用报错"也退化成静默 update。

**推荐：入参加一个显式 `intent: 'create' | 'update'`**，与 DEC-6 的新增/编辑两个入口一一对应（这也正好符合你原先「新增与编辑分开、不要一个保存按钮默默创建副本」的偏好）。提交信息的 `create|update` 仍由服务端最终按文件是否存在复核，两者不一致时以**更严格的那个**为准（create 遇已存在 → 400）。

**代价**：这是对 DEC-5 字面的一处偏离，按 Epic 规则「变更需改本 Epic」，需要你确认后我在游标里记一条修订说明（永久 Epic 在 active 期间冻结，所以我不直接改 Epic 正文）。

### Q3：`git reset --mixed` 的回滚假设可以接受吗？

**事实**：契约要求推送失败后「工作区无残留改动（`git status` 干净）」。

**推荐：回滚用 `abortRebase` + `git reset --mixed <preHead>` + 还原目标文件**，并**明确假设该文件在保存前是干净的**。绝不使用 `git reset --hard`——它会连带摧毁同仓库内其他人未提交的改动（对一台要给组员用的机器是不可接受的失败模式）。

**代价**：若工作区原本就脏（人为），回滚只保证目标文件回到 HEAD，不负责恢复他人暂存区。这条会写进已知限制。

## 5. 待办与风险

- **5.1 远端凭据**：生产推送需要凭据，属 ITEM-9。ITEM-5 的测试用本地 bare 仓库充当远端，不触碰真实凭据。
- **5.2 单实例前提**：互斥是进程内的。DEC-5 已锁「禁 pm2 cluster」，部署时若被改成多进程，互斥立即失效——这条要在 ITEM-9 的交接文档里再写一次。
- **5.3 孤儿图片**：编辑时移除图片不会删除旧文件（见 Q1 代价）。
- **5.4 大文件仓库**：每次保存都 `git add/commit/push`，内容量到几百条时提交历史会变长；`git log` 本身不影响性能，但 `pull --rebase` 的耗时随历史增长。当前规模无碍，记入观察项。
- **5.5 首次推送**：仓库尚无远端推送历史（`origin` 已加、未推）。ITEM-5 的测试不依赖它；但真机第一次保存会触发首次 `push -u`——这需要 owner 先手工推一次（`remote_publish: manual`），否则保存会以 409 失败。**这是上生产前必须做的一步。**
