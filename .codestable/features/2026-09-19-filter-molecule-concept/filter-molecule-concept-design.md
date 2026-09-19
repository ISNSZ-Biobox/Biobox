---
doc_type: feature-design
feature: 2026-09-19-filter-molecule-concept
status: approved
summary: 为 Molecules 与 Concepts 增加基于 taxonomy.json 的服务端级联筛选、可分享 URL 和非法参数归一化，不引入客户端脚本。
tags: [filters, molecules, concepts, taxonomy, ssr]
epic: biobox-foundation
item: ITEM-8
---

# ITEM-8 · filter-molecule-concept 设计

## 0. 概念与术语

| 术语 | 定义 | 归属 |
|---|---|---|
| **筛选状态** | 从当前 URL 查询参数解析出的合法筛选值集合 | 本 feature 新增 |
| **级联筛选** | 上游筛选值确定后，下游选项只展示该值允许的候选；本 feature 中只有 `type → subtype` | 沿用 Epic ITEM-8 |
| **Further** | 页面 UI 对 molecule `subtype` 的显示名称 | Epic 术语表已定义 |
| **taxonomy** | `content/taxonomy.json` 及其通过 `loadRepository('content').reference` 暴露的分类值 | Epic DEC-3 |

## 1. 范围与复杂度档位

**做**

1. `/molecules` 支持 `type`、`subtype`、`unit`、`function` 四个 GET 查询参数。
2. `/concepts` 支持 `unit`、`category` 两个 GET 查询参数。
3. 筛选选项全部来自现有 taxonomy；不在 taxonomy 中的值不会进入筛选状态。
4. `type` 选中后，Molecules 页面只展示该 type 对应的 Further；`carb` 与 `protein` 因无 subtype 不展示 Further。
5. 合法筛选状态写回 URL；刷新、复制 URL、在新标签页打开都得到相同结果。
6. 筛选结果沿用现有 `EntryList`，包括数量、卡片和已有空态。
7. 使用普通 HTML GET 表单；关闭 JavaScript 仍可以选择筛选并提交。

**明确不做**

- 不做客户端实时筛选、自动提交或新增 React island。
- 不修改 taxonomy 内容、taxonomy 编辑流程或内容字段协议。
- 不做分页、排序、保存筛选、用户偏好或跨页面筛选。
- 不把 Case、Resources、Support 或 Tags 页面纳入本 feature。
- 不改变 `EntryList` 的卡片结构和详情链接策略。

**复杂度档位：中。**

筛选本身是读侧 SSR，但需要保证 URL、taxonomy、Entry 字段和级联约束四者一致；主要风险是非法参数绕过值域、`subtype` 与 `type` 不匹配，以及筛选表单在无 JavaScript 时不可用。

## 2. 设计

### 2.1 名词层：筛选状态与参数契约

#### 当前状态

- `src/pages/molecules.astro` 与 `src/pages/concepts.astro` 只读取 `entriesOfKind()`，没有查询参数解析或筛选表单。
- `src/content-engine/reference.ts` 的 `loadTaxonomy('content')` 已提供 units、molecule type/subtype、functions、concept categories 的值集合。
- `Entry` 已提供筛选所需字段：molecule 的 `type`、`subtype`、`units`、`functions`；concept 的 `units`、`category`。
- `EntryList.astro` 已负责数量、卡片和空态展示，可以继续作为结果渲染层。

#### 变化

新增 `src/server/filters.ts`，提供纯函数式解析和过滤接口：

```ts
type MoleculeFilterState = {
  type: string | null;
  subtype: string | null;
  unit: string | null;
  function: string | null;
};

type ConceptFilterState = {
  unit: string | null;
  category: string | null;
};

parseMoleculeFilters(url: URL, reference: ReferenceBundle): MoleculeFilterState;
parseConceptFilters(url: URL, reference: ReferenceBundle): ConceptFilterState;
filterMolecules(entries: Entry[], state: MoleculeFilterState): Entry[];
filterConcepts(entries: Entry[], state: ConceptFilterState): Entry[];
```

查询参数契约：

| 页面 | 参数 | 合法来源 | 匹配方式 |
|---|---|---|---|
| `/molecules` | `type` | `reference.moleculeTypeSubtypes.keys()` | `entry.type === type` |
| `/molecules` | `subtype` | 当前合法 `type` 对应的 subtype 列表 | `entry.subtype === subtype` |
| `/molecules` | `unit` | `reference.units` | `entry.units.includes(unit)` |
| `/molecules` | `function` | `reference.functions` | `entry.functions.includes(function)` |
| `/concepts` | `unit` | `reference.units` | `entry.units.includes(unit)` |
| `/concepts` | `category` | `reference.conceptCategories` | `entry.category === category` |

解析规则：

1. 空字符串视为未选择。
2. 未知参数名忽略，不回显。
3. 已知参数值不在对应 taxonomy 集合中时忽略，不报错。
4. `subtype` 只有在 `type` 合法且该 type 的 subtype 列表包含它时才生效；缺少合法 `type` 时忽略 `subtype`。
5. `type` 合法但 subtype 列表为空时，不生成 Further 选项，也忽略任何 `subtype` 参数。
6. 多值查询参数只取第一个合法值；不把重复参数合并成 OR 筛选。
7. 合法状态按 AND 关系叠加；没有合法参数时显示完整列表，若内容目录为空则沿用现有空态。

示例：

```text
/molecules?type=lipid&subtype=phospholipid&unit=unit-placeholder&function=energy
/molecules?type=carb
/concepts?unit=unit-placeholder&category=ecology
```

### 2.2 编排层：SSR 请求流程

```mermaid
flowchart TD
  A[GET /molecules 或 /concepts] --> B[读取 URL 查询参数]
  B --> C[加载 content repository 与 taxonomy reference]
  C --> D[按页面类型归一化筛选状态]
  D --> E[按 AND 关系过滤 Entry]
  E --> F[渲染 FilterBar 与 EntryList]
  F --> G[返回包含筛选结果的 SSR HTML]
  H[用户选择筛选项] --> I[普通 GET 表单提交]
  I --> A
```

页面装配约束：

- 页面负责读取 `Astro.url`、加载 reference、调用对应 parser/filter，并将结果与选项传给 `FilterBar` 和 `EntryList`。
- `FilterBar.astro` 只负责渲染 select、当前值和提交按钮；不读取文件、不实现筛选算法、不使用客户端脚本。
- `src/server/filters.ts` 是合法值归一化和 Entry 过滤的唯一来源；页面不得各自复制过滤条件。
- `EntryList` 接收过滤后的数组，因此现有数量与空态自然反映筛选结果。
- `FilterBar` 的 action 由页面固定为 `/molecules` 或 `/concepts`；提交后 URL 是唯一状态来源。

级联行为：

1. 首次进入 `/molecules` 时不选中 type，Further 不渲染。
2. 提交 `type=lipid` 后页面渲染 Further，选项只有 `phospholipid` 与 `steroid`。
3. 提交 `type=carb` 或 `type=protein` 后页面不渲染 Further。
4. 从 `lipid` 切换到 `carb` 时，旧 URL 若仍带 `subtype`，parser 忽略该 subtype；渲染后的表单不会继续回显它。

### 2.3 挂载点

- `src/server/filters.ts`：筛选状态解析、合法值归一化与 Entry 过滤的唯一实现；删掉后筛选不能稳定复用。
- `src/components/FilterBar.astro`：两类列表共用的无 JavaScript 筛选表单；删掉后用户无法操作筛选。
- `src/pages/molecules.astro`：Molecules 的 query 装配与 type → subtype 级联选项。
- `src/pages/concepts.astro`：Concepts 的 query 装配与 Unit → Category 表单。
- `tests/server/filters.test.ts`：参数边界和过滤语义的可重复证据。

### 2.4 推进策略

1. **先建纯函数与测试**：覆盖合法值、未知值、重复参数、subtype 级联和 AND 过滤；退出信号是测试能区分每条规则。
2. **建共用 FilterBar**：先接入静态 options、当前值、提交按钮和无 JS HTML 结构；退出信号是 type 与 concept 两类页面都能复用同一组件。
3. **接入 Molecules**：读取 URL、taxonomy 和 entries，接入四个参数与动态 Further；退出信号是三类 type 场景和 URL 刷新场景成立。
4. **接入 Concepts**：接入 Unit 与 Category；退出信号是组合筛选和非法参数场景成立。
5. **回归验证**：运行测试、typecheck、build、check:samples，并完成可用浏览器环境下的桌面/手机页面检查。

### 2.5 结构健康度评估

- **文件级**：当前两个页面很薄，筛选算法若直接写进页面会造成规则重复；新增一个 `filters.ts` 是最小充分拆分。
- **目录级**：`src/components` 与 `src/server` 已有明确归属，不需要新建目录或搬移文件。
- **结论**：不做微重构；只新增一个纯逻辑模块和一个共用展示组件，保持现有目录边界。
- **超出范围的观察**：无。

## 3. 验收契约

### 正常场景

1. 打开 `/molecules?type=lipid`，Further 只包含 `phospholipid` 与 `steroid`，页面结果只包含 `type=lipid` 的词条。
2. 打开 `/molecules?type=lipid&subtype=phospholipid&unit=unit-placeholder&function=energy`，四个条件同时生效，结果数量正确。
3. 打开 `/molecules?type=carb` 或 `?type=protein`，页面不显示 Further，且不抛错。
4. 打开 `/concepts?unit=unit-placeholder&category=ecology`，两个条件同时生效，结果数量正确。
5. 在页面选择条件并提交后，地址包含对应参数；复制地址到新标签页或刷新，筛选状态和结果保持一致。
6. 关闭 JavaScript 后，普通 GET 表单仍可提交并得到筛选结果。

### 边界与错误场景

1. `/molecules?type=unknown` 不报错，未知 type 不进入状态，页面回到默认列表及其正常空态行为。
2. `/molecules?type=carb&subtype=phospholipid` 不报错，Further 不显示，非法 subtype 不回显。
3. `/molecules?subtype=phospholipid` 不报错，subtype 被忽略。
4. `/concepts?category=unknown` 不报错，未知 category 不进入状态。
5. 重复参数只取第一个合法值，不产生重复结果或异常 URL。
6. `/molecules?type=lipid&unit=unknown` 只忽略未知 unit，合法 type 仍生效。

### 明确不做的反向核对

- 不检查客户端实时筛选，因为本 feature 明确采用 GET + SSR。
- 不检查除 Molecules、Concepts 以外页面，因为不在范围内。
- 不检查 taxonomy 编辑，因为 taxonomy 仍由手工文件维护。

## 4. 风险与已确认事项

- owner 已确认采用 A：未知值不参与筛选，剩余合法条件继续生效；若无合法条件则显示默认列表。
- 当前 taxonomy 的 Unit 有 `slug` 与 `title`，现有 `ReferenceBundle` 只暴露 slug 集合；本 feature 的第一版选项值与显示文本均使用现有 slug，不扩展 taxonomy 读取接口。
- 浏览器桥接和本地监听在当前环境不可用；实现后的自动验证可完成，真实视觉与无 JS 手动验证需在可用环境补做。

## 5. 验收后回写

- 若实现改变现有架构事实，验收阶段更新 `.codestable/architecture/ARCHITECTURE.md`。
- 本 feature 不修改 v1 `.codestable/roadmap/` 文件；Epic ITEM-8 的执行进度由 `.codestable/work/epic-biobox-foundation.md` 记录。
- 本 feature 暂无需要新增的长期决定或 lesson。
