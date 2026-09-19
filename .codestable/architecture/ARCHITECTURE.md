# Biobox 架构总入口

> 状态：active
> 更新日期：2026-09-19

## 1. 项目简介

Biobox 是面向 IB DP 高中生物复习的服务端渲染网站。内容以 Git 版本化的 Markdown 文件保存，Astro 负责 SSR 页面，后台编辑器负责受保护的内容写回，搜索和筛选均从内容目录实时装配。

## 2. 核心概念 / 术语表

- **kind**：内容类型，当前为 `molecule`、`concept`、`case`、`resource`、`help`。
- **Entry**：内容引擎读取并校验后的统一词条对象，页面和搜索都消费它。
- **taxonomy**：`content/taxonomy.json` 中的 units、molecule types/subtypes、functions、categories 和 tags，是筛选与后台选项的值域来源。
- **Further**：Molecule 的 `subtype` 在前台筛选界面的显示名称。
- **筛选状态**：从 GET URL 解析出的合法筛选值；非法值被忽略，不进入过滤条件。
- **SSR 筛选**：页面读取 URL、taxonomy 和 Entry，在服务端生成筛选后的 HTML；不使用筛选客户端脚本。

## 3. 子系统 / 模块索引

### 内容引擎

`src/content-engine/` 读取 `content/`，解析 frontmatter 与正文块，校验字段和值域，并输出 `Entry` 与 `ReferenceBundle`。

### 页面与渲染

`src/pages/` 是 Astro 路由；`src/layouts/Base.astro` 提供布局；`src/components/EntryList.astro` 渲染列表；`src/components/FilterBar.astro` 渲染无 JavaScript 的 GET 筛选表单。

### 搜索与筛选

- `src/server/search.ts`：进程内搜索索引、模糊搜索、联想和相近推荐。
- `src/server/filters.ts`：唯一的筛选规则来源，负责筛选参数合法化和 Entry 的 AND 过滤。
- `src/pages/molecules.astro`：装配 `type`、`subtype`、`unit`、`function` 筛选。
- `src/pages/concepts.astro`：装配 `unit`、`category` 筛选。

### 后台与写回

`src/server/auth.ts`、`src/server/session.ts` 负责账号和会话；`src/admin/` 负责表单；`src/server/writeback.ts` 负责校验、原子写文件、Git 提交与索引重建。

## 4. 关键架构决定

- 内容目录和 taxonomy 是运行时事实来源，不建立额外的筛选索引文件。
- Markdown 正文严格按每个 `kind` 的 `BODY_BLOCKS` 顺序解析；第一个 `##` 前的非空文字会被拒绝，不能静默丢弃。
- Molecules 与 Concepts 使用普通 GET 表单表达筛选状态，URL 是唯一状态来源，因此刷新和复制 URL 会保持相同结果。
- 筛选选项只能从 `ReferenceBundle` 生成，不能在页面硬编码 taxonomy 值。
- 筛选参数先合法化再过滤：未知值忽略；合法条件按 AND 关系叠加；`subtype` 只有在当前合法 `type` 的子类列表中才生效。
- `type` 为 `carb` 或 `protein` 且没有子类时，Molecules 页面不渲染 Further。
- 内容页和筛选页保持服务端渲染；需要交互的搜索联想等功能才使用客户端孤岛。

## 5. 已知约束 / 硬边界

- `content/taxonomy.json` 目前的 Unit 选项只暴露 slug，页面暂不显示 taxonomy unit title。
- 筛选当前只覆盖 Molecules 与 Concepts，不扩展到 Case、Resources、Support 或 Tags。
- 筛选不做分页、排序、持久化偏好或客户端实时更新。
- 账号与会话位于 `data/`，不入 Git；认证实现按单实例约束运行。
- 当前仓库使用 Node 26、Astro 7、TypeScript strict、Vitest 5；验证命令以 `package.json` 为准。
