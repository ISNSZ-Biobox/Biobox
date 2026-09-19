---
doc_type: feature-design
feature: 2026-09-18-search-fuzzy-suggest
status: approved
summary: ITEM-7 内存搜索索引与模糊匹配、/search 页联想孤岛与空态三件套，并导出 rebuildIndex() 供 ITEM-5 保存后重建
tags: [search, index, react-island, epic-item-7]
---

# search-fuzzy-suggest design

来源：Epic `biobox-foundation` 子项契约 **ITEM-7**（`cs-feat`）+ DEC-4 + DEC-13。
v1 路线图与 brainstorm 已检索：路线图第 4.3 节写"build 时生成 `public/search-index.json`"，
**已被 DEC-4 取代**（进程启动时构建到内存 + 保存后重建，且不做 SSG），本设计以 Epic 为准。

## 0. 术语约定

| 术语 | 定义 | 防冲突结论 |
|---|---|---|
| 搜索索引 / index | 进程内存中的词条数组，供搜索与联想读取 | 与 DEC-4 的「内存索引」同义，不新造词 |
| 联想 / suggest | 输入过程中给出的 top N 标题提示 | Epic 原文用「联想」，沿用 |
| 相近推荐 / closest | **无匹配时**给出的 3 条最接近词条（按编辑距离） | 路线图「3 个相近推荐」，沿用；本设计赋予其可计算定义 |
| 重建 / `rebuildIndex()` | 用当前内容目录重新构建索引并整体替换 | 名字来自 DEC-4，**不得改名**（ITEM-5 依赖） |
| 索引降级 | 构建失败时不抛出到页面，改为空态或保留上一版 | 对应验收「索引构建失败时页面不白屏而是显示空态」 |
| 词条结果 vs 联想项 | 结果 = `Entry`（可跳转、带定义）；联想项 = `{ title, href }` | 新增窄类型 `SuggestItem`，避免为联想序列化整份 Entry |

## 1. 需求摘要

- **为谁**：备考学生（要"打错也能找到"）；间接服务 **ITEM-5 / ITEM-6**（保存后必须能重建索引并立即可查）。
- **成功标准**：Epic ITEM-7 的 5 条验收要点全过；`rebuildIndex()` 的签名让 ITEM-5 调用时零阻力；`/search` 之外的 15 条路由客户端 JS 仍为 0。
- **明确不做什么**：
  1. **不做正文/定义匹配**（路线图："联想只要 title 命中就够，正文权重往后放"）；主结果同样只匹配 title——契约的排序链只有「完全匹配 > 前缀 > 模糊」三级，加正文会引入第四级
  2. 不做拼音、同义词、词干还原
  3. **不做拼写容错进主结果**：编辑距离只用于空态的相近推荐
  4. 不做结果分页（DEC-8 明确无分页）
  5. **不做全站联想**——owner 2026-09-18 决定：孤岛只挂 `/search`，其余内容页维持零客户端 JS（DEC-13）
  6. 不做索引落盘/构建期生成（DEC-4：内存，不做 SSG）
  7. 不改 `admin/*`、不改设计语言与 `tokens.css`
- **复杂度档位**：**低-中**。纯读、无持久化、无并发、无信任边界；风险集中在两处——排序语义的可验证性、以及"唯一一个客户端孤岛"的边界。

## 2. 设计

### 2.1 名词层

**现状**

- `src/server/content.ts:4-6` — `allEntries()` 每次调用都执行 `loadRepository('content')`，**每请求重读磁盘**。
- `src/pages/search.astro:9-22` — 打分与排序内联在页面里：`title === q ? 0 : startsWith ? 1 : includes ? 2 : -1`，排序为 `score` → `updatedAt` 降序，**缺 slug 次序**。
- `src/pages/search.astro:22` — `closest = allEntries().slice(0, 3)`。**未排序、与查询无关**，而界面标签写的是 "Closest terms" → 标签在说假话（已登记为既有缺陷，本子项的「空态三件套」交付正是它的归属）。
- 不存在索引模块、不存在联想端点、不存在客户端孤岛。

**变化**

新增 `src/server/search.ts`：

| 接口 | 签名 | 来源位置 |
|---|---|---|
| 重建 | `rebuildIndex(loader?: () => Entry[]): void` | DEC-4「保存成功后由保存流程调用」；`loader` 默认 `allEntries`，是给测试注入坏数据源的唯一缝 |
| 搜索 | `searchEntries(query: string): Entry[]` | 从 `search.astro:9-22` 迁移 + 补 slug 次序 |
| 联想 | `suggest(query: string, limit = 6): SuggestItem[]` | Epic「输入联想（top 6）」 |
| 相近 | `closestEntries(query: string, limit = 3): Entry[]` | Epic「空态三件套（3 个相近推荐）」 |
| 类型 | `interface SuggestItem { title: string; href: string }` | 联想项只需标题与链接 |

示例（`searchEntries`，来源：Epic ITEM-7 验收要点原文）：

```
契约原文：排序为完全匹配 > 前缀 > 模糊 > updatedAt 降序，
         updatedAt 相同时以 slug 升序为第二关键字

searchEntries('Eutrophication')   // 完全匹配
  → [ sample-eutrophication, ...其余按 updatedAt 降序, 同 updatedAt 则 slug 升序 ]
searchEntries('eutroph')          // 前缀
searchEntries('trophic')          // 子串（= 契约里的「模糊」）
```

排序实现为三级键：`score 升` → `updatedAt 降` → `slug 升`。**大小写不敏感**：比较前统一 `toLowerCase()`。

新增 `src/pages/search/suggest.json.ts` → `GET /search/suggest.json?q=`：

```
出参：{ items: SuggestItem[] }        // q 为空或全空白 → { items: [] }
```

新增 `src/components/SearchBox.tsx`（**唯一客户端孤岛**）：

```
props: { initialQuery: string; suggestUrl: string }
无 JS 时：渲染 <form action="/search" method="get"><input name="q"> — 仍可提交
有 JS 时：输入 → 150ms 防抖 → fetch(suggestUrl) → 下拉 top 6
```

### 2.2 编排层

**主流程图**

```
搜索页：GET /search?q=
  search.astro
    ├─ 索引未构建 → rebuildIndex()（首次访问惰性构建；失败 → 空索引）
    ├─ searchEntries(q) ─────────────→ 结果卡片网格
    └─ 无匹配 → closestEntries(q, 3) → 空态三件套（3 相近推荐 + Clear + Request a term）

联想：/search 页头栏 SearchBox（孤岛）
  输入 → 150ms 防抖 → GET /search/suggest.json?q=
    → suggest(q, 6) → 下拉 top 6
  请求失败或结果为空 → 不渲染下拉（**不影响表单提交**）

ITEM-5 保存成功后：rebuildIndex() → 下一次 searchEntries 立即读到新内容（DEC-4）
```

**现状 → 变化**

- 索引构建时机：无 → **首次访问惰性构建 + `rebuildIndex()` 显式重建**（DEC-4 只规定"启动时全量构建"与"保存后重建"；惰性构建是等价的实现选择，且**不阻塞进程启动**——构建失败也不会让服务器起不来）
- 每请求重读磁盘 → 读内存索引
- 页面内联打分 → 模块内统一打分（**单一真相**，供页面与联想端点共用）
- 无联想 → 一条 150ms 防抖的请求
- 空态推荐说谎 → 按编辑距离真算

**流程级约束**

1. 索引**只在进程内存**：不落盘、不参与构建（DEC-4）
2. 联想**只匹配 title**；主结果同样只匹配 title（见"明确不做"第 1 条）
3. 构建失败**不得抛到页面**：冷启动失败 → 空索引（页面显示空态）；运行中重建失败 → **保留上一版**（一次坏保存不该把搜索清空）
4. 孤岛**只挂 `/search`**；其余路由零客户端 JS（DEC-13 + owner 决定）
5. 联想端点**只读**，因此不参与 ITEM-5 的临界区（DEC-5 的互斥范围是"写文件 + 提交 + 推送"，不含读索引）

### 2.3 挂载点

判据：删了它，本 feature 是否消失。

- `src/server/search.ts`（**新**）— 删了则无索引、无匹配，feature 消失
- `src/pages/search/suggest.json.ts`（**新**）— 删了联想无数据来源
- `src/components/SearchBox.tsx`（**新**）— 删了联想无交互载体
- `src/layouts/Base.astro`（改）— `/search` 条件挂载孤岛的**集成点**
- `src/pages/search.astro`（改）— 结果与空态的**消费点**

以下**不算**挂载点（内部实现改动，删了 feature 不消失）：`src/server/content.ts` 的 `allEntries()` 保持不动（索引模块调用它，不反过来改它）。

### 2.4 兼容性

- `rebuildIndex()` 的默认参数使其对 ITEM-5 是零参数调用，符合 DEC-5 第 7 步的写法。
- `searchEntries` 的返回类型沿用 `Entry`，页面渲染代码不变。
- 现有 101 个测试不应受影响（不改 content-engine、不改 auth）。

### 2.5 微重构

**结论：不做。**

`searchEntries` 从 `search.astro` 内联迁移到 `src/server/search.ts` 属于本 feature 的**本职改动**（契约要求它可被保存流程与联想端点共用），不是"行为等价的搬迁"，因此不单独立步。

## 3. 验收契约

### 关键场景清单（每条对应一个可验证行为约束）

| # | 场景 | 证据形式 |
|---|---|---|
| 1 | `eutroph` 命中 `sample-eutrophication` | 单测（真实 `content/`） |
| 2 | 大小写不敏感：`EUTROPH` 同结果 | 单测 |
| 3 | 排序三分级：完全匹配 > 前缀 > 子串 | 单测（构造三组同 query 词条） |
| 4 | 同级内 `updatedAt` 降序；`updatedAt` 相同时 `slug` 升序 | 单测（构造同日两条） |
| 5 | `suggest` 至多 6 条、只按 title 命中 | 单测 |
| 6 | 空 query → 空数组（不返回全量） | 单测 |
| 7 | `rebuildIndex()` 调用后新内容立即可查 | 单测（注入 loader 返回新数据集） |
| 8 | 构建失败：冷启动 → 空态；运行中 → 保留上一版 | 单测（注入抛错的 loader） |
| 9 | `/search` 有 1 个孤岛；其余 15 条路由 `<script type="module">` 计数仍为 0 | 构建后 curl 计数（脚本断言） |
| 10 | 无 JS 时 `/search` 搜索框仍能提交表单 | 读渲染出的 HTML 确认 `<form action="/search" method="get">` 与 `name="q"` |
| 11 | 空态 3 条推荐按编辑距离最近，不再是"前 3 条" | 单测 + 截图 |

### 反向核对项

- 不新增运行时依赖（React / Tailwind / shadcn 已在 DEC-13 契约内）
- 不改设计语言、不改 `tokens.css`、不改 `admin/*`
- 不引入索引持久化文件（DEC-4）
- 不动 ITEM-5 / ITEM-6 / ITEM-9 的代码
- **不含测试代码与 framework 选型**（测试用既有 vitest；不引入新测试框架）
