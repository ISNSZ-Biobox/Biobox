---
doc_type: feature-design
feature: 2026-09-18-ui-redesign
status: approved
summary: 按参考站（medusajs.com / glideapps.com）重定 Biobox 设计语言并落地竖切，改用 React + Tailwind v4 + shadcn/ui
tags: [frontend, design-tokens, shadcn, dark-mode]
---

# ui-redesign design

## 0. 术语约定

| 术语 | 定义 | 防冲突结论 |
|---|---|---|
| 设计令牌 / design token | 具名的设计值（颜色 / 字阶 / 间距 / 圆角 / 断点），是设计语言的唯一真相 | 与现有 `tokens.css` 的"令牌"同义，不新造词 |
| 角色命名 | 按用途命名（`--primary` / `--background` / `--border`），shadcn 约定 | 与现有**位置命名**（`--canvas` / `--base` / `--subtle`）相对 |
| 位置命名 | 按版面上的位置命名（"画布底""次级底"） | 现状 `tokens.css` 用的就是这套；随本 feature 退场 |
| 交互孤岛 / island | Astro 中带 `client:*` 指令、会水合的 React 组件 | 沿用 Epic DEC-13 已确立的用法 |
| 容器导轨 / rail | 固定最大宽度容器两侧贯通全页的 1px 竖线，用于分块而非靠留白 | 新概念；grep 全仓无同义用法 |

**一处必须显式区分的一词两义**（grep `--accent` 发现）：

- 现有 `tokens.css`：`--accent` = **品牌绿**（`#0f7a4a`）
- shadcn 约定：`--accent` = **hover / 选中态的浅底色**（通常为中性浅灰）

同一名字两个概念会让搜索完全失效。**结论：品牌色一律走 `--primary`；`--accent` 只保留 shadcn 语义。
旧 `--accent` / `--accent-hover` / `--accent-tint` 随 `tokens.css` 退场，不迁移。**

## 1. 决策与约束

### 需求摘要

- **做什么**：把站点前端视觉重做到参考站（medusajs.com + glideapps.com）的水准，实现层改用 React + Tailwind v4 + shadcn/ui；先跑通竖切（首页 / 列表 / 详情），验收后再铺开。
- **为谁**：备考 IB DP 生物的学生（可读性优先）+ 非编程组员（后台编辑）。
- **成功标准**：竖切覆盖的界面在 3 档断点 × 浅/深两模下截图通过，与本文第 2.1 节令牌表逐条对照；`astro build` + 两份 `tsc` + 101 个既有测试全绿。
- **明确不做什么**：
  1. 不做手动主题开关（只跟随系统 `prefers-color-scheme`）
  2. **不迁移后台页面**（`src/pages/admin/*` 保持现状）；内容页**全站铺开**已在范围内（见决策 9）
  3. 不做后台 5 种表单、搜索联想、级联筛选（ITEM-6 / 7 / 8）
  4. 不动 ITEM-5 保存写回、ITEM-9 部署
  5. 不引入第二个 UI 组件库或图表库
  6. 不做展示衬线字体（owner 已定：Inter + 等宽标签）
  7. 不保留旧 `tokens.css` 的类（`.card` / `.grid` / `.btn` 等）作为长期 API——**但 `tokens.css` 文件本身
     在后台页面迁移前必须保留**，因为 `admin/*` 仍依赖它的 `.btn` / `.input` / `.display` / `.meta` / `.plain`

### 复杂度档位

走默认档位，无偏离。

### 关键决策

1. **令牌单一真相落在 `src/styles/global.css`**（Tailwind `@theme` + shadcn 角色变量）。
   - 换一种做法（令牌仍留在 `tokens.css`）会不同：会出现两套令牌同时生效，颜色/圆角定义重复，必然漂移。
   - 依据：owner 既定偏好"同一数据只保留一处真相"。
2. **`tokens.css` 在竖切期间保留、不删除**。
   - 理由：竖切要重写的 `Base` / `EntryList` / `EntryDetail` 是 **13 个页面的共同入口**，但仍有页面直接用旧类（`search.astro` 的 `.btn btn--ghost`、`units` / `sections` / `support` 的 `.empty`）。删掉 `tokens.css` 会让这些页面在过渡期变裸。
   - 退出条件：全站铺开完成后删除，作为独立一步。
3. **品牌色 = 既有绿 `#0f7a4a`**，落在 `--primary`。
   - 依据：owner 最初的设计约束是"白底黑字 + 绿色点缀"，此后只改过衬线字体与深色模式，**绿色未被推翻**。参考站的中性基底照抄，品牌色沿用既有，不重新发明。
4. **深色模式用媒体查询，不用 `.dark` class**。
   - 换一种做法会不同：class 方案需要一段 head 内联脚本读 `matchMedia` 才能免闪烁，那会在内容页引入客户端 JS，**违反 DEC-13 的交互孤岛原则**；媒体查询方案零 JS、零闪烁。
   - 因此 Tailwind 的 `dark:` 变体保持默认（即 `prefers-color-scheme: dark`），**移除 global.css 现有的 `@custom-variant dark` 覆盖**。将来要做手动开关时再切回 class 方案。
5. **圆角一套阶梯**：小控件 6px / 容器 8px / 徽标与 chip 走 pill。机制上由 shadcn 的 `--radius` 基准值 + calc 阶梯派生。
6. **字体**：`Inter`（已自托管于 `public/fonts/inter.woff2`）+ 等宽用于标签/徽标/数值。删除 `Fraunces` 的 `@font-face` 与 `--font-display`；`public/fonts/fraunces.woff2` 随之不再被引用。
7. **后台页面不套本次设计语言**（本轮不动 `src/pages/admin/*`），与 `design-taste-frontend` 把 admin panel 列为 out of scope 的判断一致。
8. **（实现期新增，2026-09-18）遗留变量的改名**：`tokens.css` 与 `global.css` 都在 `:root` 上定义 `--accent`，
   而 `tokens.css` 因导入顺序在后会赢——运行时 `--accent` 是旧品牌绿，会让 shadcn 用 `accent` 的组件
   （下拉 / 选择 / Command，ITEM-6/7/8 将会引入）hover 底色变绿。`--radius-sm` 同样撞名（旧值 8px 赢），
   且它在 `tokens.css` 里只有定义、从未被使用。
   - **决定**：在 `tokens.css` **内部**把 `--accent` / `--accent-hover` / `--accent-tint` 改名为 `--legacy-*`，
     并删除未使用的 `--radius-sm`。改的是定义 + 8 处内部引用；`.astro` 中无任何文件直接引用 `var(--accent)`，
     故爆炸半径为零，且行为完全不变（`.btn--primary` / `.badge--hl` / `:focus-visible` 仍是同一支绿）。
   - **为什么不是新增令牌层**：改名让第 0 节的规则（"旧 `--accent` 三兄弟不迁移"）从说法变成事实，
     且不必改动已定稿的 import 顺序。代价是本节 2.5 中"本次不修改 `tokens.css`"一句作废——见下。
   - **（实现期追加，2026-09-18）同一思路的第二处**：`tokens.css` 的 `body` 规则是**未分层**的，
     而 `global.css` 的 `@apply bg-background text-foreground` 在 `@layer base` 内——按 CSS 级联层规则
     **未分层优先于分层**，于是旧的 `body { background: var(--canvas); color: var(--ink) }` 永远压住新主题，
     深色模式下背景恒为白、正文恒为近黑（实测：`prefDark=true` 而 `bodyBg=rgb(255,255,255)`）。
     - **决定**：从 `tokens.css` 的 `body` 规则中**删除 `background` 与 `color` 两条声明**，
       由新令牌层独家掌握主题；保留 `margin` / `font-family` / `font-size` / `line-height` /
       `-webkit-font-smoothing`，故未迁移页面的基础排版不受影响。
     - 浅色的副作用：正文色由 `--ink`(#111512) 变为 `--foreground`(#18181b)，两者均为近黑，可接受且属预期。
9. **（实现期新增，2026-09-18）铺开范围调整为全站内容页**：owner 指示「先把网站模版开发完成，
   然后再去弄细节，我至少要 mvp」。
   - **含义**：竖切三页之外的 **8 个内容页**（`molecules` / `concepts` / `case-studies` / `resources` /
     `support` / `units` / `sections` / `search`）纳入本次范围；后台两页仍不动。
   - **连带变化**：第 3 节的反向核对项由"不应包含这 8 个文件"反转为"**只**不应包含 `src/pages/admin/*`"；
     第 2.3 挂载点中"竖切路由"扩展为"全部内容页路由"。
   - **为什么可以提前铺开而不违背"竖切先行"**：这 8 个页面几乎全是薄壳——`tags/*` 走 `EntryList`、
     三个详情页走 `EntryDetail`（共享层已迁移完毕），其余各页的差异只在自身标记与空态。
     竖切已经验证了令牌层与共享层，铺开是**重复应用已验证的模式**，不是引入新结构。
   - **`tokens.css` 的删除时点不变**：仍等后台页面迁移，因为 `admin/*` 依赖它。
10. **（实现期新增，2026-09-18）遗留元素规则的级联收窄**：铺开实测发现 `tokens.css` 的**未分层元素规则**
    压过迁移页的工具类（与决策 8 第二处、决策 9 同一根因的第三、四处）。
    - **实测证据**：`/resources` 的 h2 计算值为 `Fraunces 28px / 400`，而该元素上就挂着
      `text-[20px] … lg:text-[22px] font-semibold`；`h1` 正常，只因 `tokens.css` 里没有裸 `h1` 规则。
      另发现 `a { color: inherit }` 同样压掉工具类的 `hover:text-primary`（悬停变绿实际失效，截图看不出）。
    - **决定**：把真正冲突的两条收窄为 `h2:not([class])` 与 `a:not([class])`——**裸元素**才继承旧默认，
      **带工具类的元素**归新层。后台的 `<h2>Accounts</h2>`（无类）与无类链接因此保持原样。
    - **为什么不走 `@layer legacy`**：那要求层顺序插在 Tailwind `base`（preflight）之上、`utilities` 之下，
      而 preflight 会把 `h2` 重置为 `inherit`；层顺序一旦排错，后台标题会直接掉成正文大小。
      `:not([class])` 不依赖对 Tailwind 内部层顺序的假设，爆炸半径明确、可逆。
    - **附带修掉一处本 feature 自己引入的回归**：`--font-display` 仍指向已被本 feature 删除的 Fraunces，
      使后台 `.display` h1 与裸 h2 回退成系统衬线。改为 `var(--font-body)`；后台字号与间距不变，
      只是不再渲染"幽灵衬线"。

### 前置依赖

无。

## 2. 名词与编排

### 2.1 名词层：设计令牌

**现状**

- `src/styles/tokens.css`（397 行）定义 32 个**位置命名**令牌 + 一套全局类。令牌分七组：
  色（canvas/base/subtle、ink/ink-secondary/ink-muted/ink-inverse、border-subtle/default/strong、accent/accent-hover/accent-tint、info/warning/danger）、
  字体（font-display/font-body/font-mono）、圆角（input 4px / sm 8px / card 12px / pill）、
  间距（space-1..8 = 4/8/12/16/24/32/48/64）、容器（container 1120px、prose 680px、gutter 20/40px）。
- `src/styles/global.css`：Tailwind 入口 + shadcn 角色变量，当前值是 shadcn preset 的**中性默认值**（与品牌无关）。
- 字阶实际以固定 px 硬写在规则里（`.display-xl` 36→56px、`.display` 30→40px、`h2` 24→28px、`.card__title` 20→22px、`.lede` 17→18px、`.meta` 14px、眉标 12px、徽标 11px）。

**变化**

1. **新增：Biobox 设计令牌表**（下表即契约；浅/深两套值来自同一批名字）。写入 `global.css`。

| 令牌 | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `--background` | `#ffffff` | `#09090b` | 页面底 |
| `--foreground` | `#18181b` | `#fafafa` | 正文 |
| `--card` / `--card-foreground` | `#ffffff` / `#18181b` | `#18181b` / `#fafafa` | 卡片 |
| `--popover` / `--popover-foreground` | `#ffffff` / `#18181b` | `#18181b` / `#fafafa` | 浮层 |
| `--primary` | `#0f7a4a` | `#3fbf7f` | 品牌绿：链接、主按钮、HL 徽标、焦点环 |
| `--primary-foreground` | `#ffffff` | `#09090b` | 绿底上的字 |
| `--secondary` / `--secondary-foreground` | `#f4f4f5` / `#18181b` | `#27272a` / `#fafafa` | 次按钮 |
| `--muted` / `--muted-foreground` | `#f4f4f5` / `#52525b` | `#27272a` / `#a1a1aa` | 次级信息、图注 |
| `--accent` / `--accent-foreground` | `#f4f4f5` / `#18181b` | `#27272a` / `#fafafa` | **仅** hover / 选中浅底 |
| `--destructive` | `#b4232a` | `#e5484d` | 错误 |
| `--border` / `--input` | `#e4e4e7` | `rgba(255,255,255,.12)` | 分隔线 / 输入框描边 |
| `--ring` | `#0f7a4a` | `#3fbf7f` | 焦点环 |
| `--radius` | `0.5rem`（派生 6 / 8 / 11 / 14px） | 同浅色 | 圆角基准 |

2. **字阶改为 Tailwind 的 `text-*` 阶梯**，不再用 px 硬写。目标值（桌面 / 手机）：

| 用途 | 桌面 | 手机 | 行高 | 字距 |
|---|---|---|---|---|
| 首页主标题 | 48px | 32px | 1.02 | -0.02em |
| 页面标题 | 32px | 26px | 1.10 | -0.02em |
| 区块标题 | 22px | 20px | 1.25 | -0.01em |
| 卡片标题 | 17px | 17px | 1.35 | 0 |
| 正文 | 17px | 16px | 1.65 | 0 |
| 次级 | 14px | 14px | 1.50 | 0 |
| 等宽标签 | 12px | 12px | 1.20 | 0.08em 大写 |

3. **间距阶梯**：沿用 `4 / 8 / 12 / 16 / 24 / 32 / 48 / 64`（与现有 `--space-1..8` 数值一致，故不构成视觉破坏）。
4. **容器**：正文最大宽 68ch；内容容器最大宽 1120px；手机左右留白 20px、桌面 40px（沿用现值）。
5. **删除**：`--font-display` 与 `Fraunces` 的 `@font-face`；`--accent` 的旧品牌语义（见第 0 节）。

**接口示例**（令牌消费方式，两处）

```css
/* 来源：src/styles/global.css（本 feature 新增的 @theme 段） */
@theme inline {
  --color-primary: var(--primary);   /* Tailwind 侧：bg-primary / text-primary 可用 */
  --radius-sm: calc(var(--radius) * 0.75);
  --radius-md: calc(var(--radius) * 1);
  --radius-lg: calc(var(--radius) * 1.375);
}
```

```astro
<!-- 来源：src/layouts/Base.astro，深色由媒体查询接管，无需 class 与脚本 -->
<main id="main" class="mx-auto max-w-[1120px] px-5 lg:px-10">
  <slot />
</main>
```

### 2.2 编排层：渲染与主题切换流程

**主流程图**

```mermaid
flowchart TD
  A[请求任一内容页] --> B[Astro 服务器渲染]
  B --> C[Base.astro 布局]
  C --> D[import global.css<br/>Tailwind + 设计令牌]
  C --> E[import tokens.css<br/>过渡期遗留]
  D --> F[组件：EntryList / EntryDetail / 页面 scoped 样式]
  E --> F
  F --> G[HTML 响应]
  H[系统 prefers-color-scheme] --> D
```

**现状**

- `Base.astro` 顶部只 import `tokens.css`；页面与组件用位置命名令牌 + 全局类；主题只有浅色一种。
- 拓扑：线性渲染管线，无分支、无客户端状态。

**变化**

- `Base.astro` 的样式 import 顺序变为 `global.css` → `tokens.css`（后者为过渡期遗留，保证未迁移页面不裸）。
- **新增主题分支**：`global.css` 在 `@media (prefers-color-scheme: dark)` 下覆盖同一批令牌名。**这是一条纯 CSS 分支，不引入任何运行时状态**。
- 移除 global.css 里的 `@custom-variant dark` 覆盖（见决策 4），让 Tailwind 的 `dark:` 回到媒体查询语义。
- 拓扑不变（仍是线性管线），新增的只是一个 CSS 媒体查询分支。

**流程级约束**

- **错误语义**：令牌缺失不是运行期错误，而是静默回退（CSS 变量取不到值 → 声明作废）。因此每条令牌必须同时给出浅/深两套值，**不允许只写一套**；验收用截图而非断言，不做全站色值断言（浏览器默认样式与图片会误报）。
- **幂等性**：纯声明式样式，重复渲染无副作用。
- **并发 / 顺序**：无。样式表顺序即优先级顺序，`global.css` 必须在 `tokens.css` 之前（否则 Tailwind preflight 会压掉旧令牌的裸元素规则）。
- **可观测点**：无新增。深色是否生效以浏览器 `prefers-color-scheme` 模拟为准。

### 2.3 挂载点清单

判据：删掉它，本 feature 是否从用户视角消失。

- 布局入口：`src/layouts/Base.astro` 的样式 import 顺序与 `<html>` 主题属性 — 修改
- 设计令牌宿主：`src/styles/global.css` — 修改（已有文件，本次成为令牌唯一真相）
- 令牌消费方：`src/components/EntryList.astro`、`src/components/EntryDetail.astro` — 修改（重写为 Tailwind 工具类）
- 竖切路由：`src/pages/index.astro`、`src/pages/all.astro`、`src/pages/case-studies/[slug].astro` — 修改
- 未迁移页面的兜底：`src/styles/tokens.css` 的继续生效 — 保持（过渡期挂载点，全站铺开后删除）

**不引入**新路由、新配置项、新环境变量、新 schema、新定时任务。

### 2.4 推进策略

前端范式：静态结构 → 视觉层接入 → 主题接入 → 联调收尾。

1. **令牌落地**：`global.css` 写入第 2.1 节令牌表（浅/深两套）+ `@theme` 映射。
   退出信号：`build` 绿；产物 CSS 中浅/深两套值都出现。
2. **共享层静态结构**：`Base.astro` + `EntryList.astro` + `EntryDetail.astro` 改为 Tailwind 工具类 + 新令牌。
   退出信号：三个路由（`/`、`/all`、`/case-studies/sample-eutrophication`）能渲染出完整布局。
3. **竖切三页收尾**：首页 / 列表 / 详情在 3 档断点下与令牌表逐条对照。
   退出信号：桌面 1280 / 平板 800 / 手机 390 截图通过。
4. **主题接入**：验证深色模式在媒体查询下生效且无闪烁、无客户端 JS。
   退出信号：首页 `<script type="module">` 计数仍为 0；深浅两套截图都正确。
5. **过渡期回归**：未迁移页面（`/molecules`、`/search`、`/units`、`/sections`、`/support`）仍可读、不裸。
   退出信号：这些路由 200 且关键类（`.card` / `.empty` / `.btn`）仍有效。
6. **guidelines 缺陷清理**：只做属于竖切页面 + 共享层的条目。
   退出信号：清单内条目逐条有证据。

### 2.5 结构健康度与微重构

##### 评估

- **文件级 — `src/styles/tokens.css`（397 行）**：单一职责（一套设计语言），未超 500 行阈值；本次因决策 8 需做一次**行为不变的变量改名**（`--accent*` → `--legacy-accent*`，删未使用的 `--radius-sm`），不改变任何样式效果。
- **文件级 — `src/styles/global.css`（131 行）**：单一职责（Tailwind 入口 + 令牌）。本次将成为令牌唯一真相，预期增至约 200 行，仍在阈值内。
- **文件级 — `src/layouts/Base.astro`（224 行）**：混了两件事——文档外壳（head / nav / footer）与约 130 行 scoped 样式。本次重写其样式块，**首屏结构不变**。行数可控。
- **文件级 — `src/components/EntryDetail.astro`（145 行）/ `EntryList.astro`（90 行）**：职责单一，健康。
- **目录级 — `src/components/`（现有 3 个 + `ui/` 1 个）**：新增文件数 0，不延续摊平。
- **目录级 — `src/styles/`（2 个文件）**：不挤。

##### 结论：不做微重构

理由：待改文件均未达任一处理阈值；本次改动量虽大但集中在"替换样式表达方式"，不涉及职责重划或模块拆合。`Base.astro` 的两件事混写是既有状态，本次只替换其中一侧，不足以支撑一次独立的结构改动。

##### 超出范围的观察

- `src/layouts/Base.astro`：文档外壳与导航/页脚样式混在一个文件里，随站点结构变复杂会继续膨胀。建议后续走 `cs-refactor` 拆出导航与页脚组件，本 feature 不动。
  → 建议后续走 `cs-refactor` 处理，本 feature 不动。

## 3. 验收契约

### 关键场景清单

| 输入 / 触发 | 期望可观察结果 |
|---|---|
| 打开 `/`（桌面 1280） | 主标题 48px / 行高 1.02 / 字距 -0.02em；页面左右有容器导轨；无任何卡片投影 |
| 打开 `/all`（有样例内容） | 卡片网格 3 列，卡片为 1px 描边 + 8px 圆角 + 无投影；错误页无 |
| 打开 `/case-studies/sample-eutrophication` | 五段顺序不变；Definition 为品牌绿浅底块；Sources 为带边框列表 |
| 打开 `/all`（内容为空态） | 空态三件套仍在（眉标 + 一句标题 + 一行例子），且用新令牌渲染 |
| 系统切到深色后打开上述任一页 | 页面底色变 `#09090b` 一类的深色，文字与描边可比；**无首屏闪白** |
| 键盘 Tab 遍历首页 | 每个可聚焦元素有品牌绿焦点环，不被 sticky 顶栏遮挡 |
| 打开 `/molecules`、`/search`、`/units`、`/sections`、`/support`（未迁移页） | 均 200，且 `.card` / `.empty` / `.btn` 仍生效，不出现裸样式 |
| 打开首页源码 | `<script type="module">` 计数为 0（内容页零客户端 JS） |
| 长标题词条（≥100 字符）在 `/all` 渲染 | 标题不溢出卡片（换行或截断），卡片宽度不被撑破 |

### 明确不做的反向核对项

- 全站铺开：`git diff` 不应包含 `src/pages/admin/*`、`src/pages/molecules.astro`、`src/pages/concepts.astro`、`src/pages/resources.astro`、`src/pages/support.astro`、`src/pages/units.astro`、`src/pages/sections.astro`、`src/pages/search.astro`、`src/pages/tags/*`
- 手动主题开关：代码中不应出现 `localStorage` 读取主题、不应出现 `classList.add('dark')`
- 第二个 UI 库：`package.json` 不应新增除 shadcn 生态外的 UI 组件库
- 展示衬线：产物 CSS 中不应出现 `Fraunces`
- 旧类作为长期 API：`.btn` / `.card` / `.grid` 在竖切页面中不应再被引用（过渡页面除外）

## 4. 与项目级架构文档的关系

- **名词** ← 设计令牌表（浅/深两套 + 角色命名约定）→ 应进 `architecture/ARCHITECTURE.md` 的"核心概念 / 术语表"与"已知约束/硬边界"。
- **动词骨架** ← 样式装载顺序（`global.css` → `tokens.css`）与"深色走媒体查询、零客户端 JS"的渲染约束 → 进"结构与交互"。
- **流程级约束** ← "内容页零客户端 JS"（已由 DEC-13 确立）、"每条令牌必须双套值"→ 进"已知约束"。
- 关联已有 doc：`architecture/ARCHITECTURE.md` 目前是空骨架（第 1–5 节均无内容）。本 feature 是首个往里填的，acceptance 阶段需补"核心概念/术语表"与"已知约束"两节，并新增一条指向设计令牌宿主的描述。
