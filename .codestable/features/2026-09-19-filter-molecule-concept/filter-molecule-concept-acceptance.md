# ITEM-8 · filter-molecule-concept 验收报告

> 阶段：阶段 3（验收闭环）
> 验收日期：2026-09-19
> 关联方案：`.codestable/features/2026-09-19-filter-molecule-concept/filter-molecule-concept-design.md`
> 状态：owner 已确认验收通过

## 1. 接口契约核对

- [x] `parseMoleculeFilters` 与方案 2.1 的 `MoleculeFilterState` 一致，支持 `type/subtype/unit/function`。
- [x] `parseConceptFilters` 与方案 2.1 的 `ConceptFilterState` 一致，支持 `unit/category`。
- [x] `filterMolecules` 与 `filterConcepts` 按 AND 关系过滤，匹配方式与参数契约一致。
- [x] 所有合法值均来自 `ReferenceBundle`；页面没有硬编码 taxonomy 值。
- [x] `subtype` 仅从当前合法 `type` 的子类集合解析。

## 2. 行为与决策核对

- [x] 未知值被忽略，其他合法值继续生效；无合法值时显示默认列表，符合 owner 选择的 A 方案。
- [x] `carb`/`protein` 没有 subtype 时，页面不生成 Further 字段。
- [x] 筛选状态来自 URL，表单使用普通 GET 提交，无客户端筛选脚本。
- [x] `EntryList` 继续负责结果数量、卡片和空态，未改变列表卡片结构。
- [x] 代码挂载点与 design 2.3 一致：filters 模块、FilterBar、两个页面、专项测试均实际存在。
- [x] 反向 grep 未发现页面外复制筛选规则；筛选页面未新增 `<script>` 或 `client:` 挂载。

## 3. 验收场景核对

- [x] `/molecules?type=lipid`：真实 SSR HTML 含 `type`、`subtype`、`unit`、`function` 表单字段，Further 含 `phospholipid` 与 `steroid`。
- [x] `/molecules?type=carb&subtype=phospholipid`：真实 SSR HTML 不含 Further 或 `subtype` 字段。
- [x] `/molecules?type=unknown&unit=unit-placeholder`：真实 SSR HTML 保留合法 Unit 条件并正常渲染内容。
- [x] `/concepts?unit=unit-placeholder&category=ecology`：真实 SSR HTML 含 Unit 与 Category 字段。
- [x] 无 JavaScript 页面证据：Molecules 与 Concepts SSR 响应均包含 0 个 `<script>` 标签；表单为 `method="get"`。
- [x] 纯函数边界：7 条专项测试覆盖合法值、未知值、重复参数、subtype 级联和 AND 过滤。
- [x] 浏览器肉眼截图：当前环境不提供可用浏览器桥接；owner 接受以真实 HTTP SSR 验证替代结构与行为，视觉截图作为后续环境就绪后的非阻塞补验收项。

## 4. 术语一致性

- [x] 代码使用 `type`、`subtype`、`Further`、`taxonomy`、`ReferenceBundle`，与设计和 Epic 术语一致。
- [x] 未新增与 `subtype`、`unit`、`category` 冲突的同义词。

## 5. 架构归并

- [x] 更新 `.codestable/architecture/ARCHITECTURE.md`：补充 Entry、taxonomy、SSR 筛选、FilterBar、filters 模块、页面装配和硬约束。

## 6. Requirement 回写

- [x] 跳过：本方案没有 `requirement` 字段，项目当前没有被 attention.md 指定为 canonical requirement 位置；能力事实已归并到架构文档与 Epic。

## 7. Roadmap 回写

- [x] 跳过：本 feature 没有 `roadmap` / `roadmap_item` 字段；不修改 v1 `.codestable/roadmap/` 历史文档。

## 8. Attention 候选盘点

- [x] 候选：无。本 feature 未暴露需要每次会话启动必读的新环境约束。

## 9. 遗留

- 浏览器截图和实际点击路径仍需在可用浏览器环境补做；不影响已完成的 SSR、纯函数和自动化验收证据。
- 当前 Unit 筛选显示 slug 而非 title，属于既有 `ReferenceBundle` 边界，不在本 feature 扩展。
- 本次实现未创建正式 commit，等待 owner review 后按 Epic 的 `milestone_commit: authorized` 策略提交。
