---
doc_type: ops-guide
slug: taxonomy-change
component: biobox-content
status: current
summary: 分类表 content/taxonomy.json 的维护流程、批量检查、验证与回滚注意事项
tags: [ops, taxonomy, content]
last_reviewed: 2026-09-20
---

# 分类表变更（taxonomy 负责人）

分类表是 `content/taxonomy.json` 一个文件，负责内容表单里的可选值：unit、molecule type/subtype、function、category、tag、level、resource kind。它**没有后台编辑器**，修改方式就是编辑这个文件并通过正常的 Git 流程提交。

本指南给负责维护分类表的负责人。内容编辑者不会看到管理界面，只能从已有选项里选择。

## 1. 变更的影响范围

分类表和内容条目是强校验关系：条目里出现的值必须能在分类表里找到，否则读取时直接失败，全站页面（包括后台编辑页）都会打不开——这是故意设计的 fail loud，不是可以忽略的警告。

因此：

- **重命名或删除一个值**，必须同时改掉所有引用它的条目，同一次提交一起完成。
- **新增一个值**通常安全，但要确认新值在各 kind 的语义下确实适用。
- 分类表坏结构（缺数组、重复值、不合法 slug 等）会让整站不可用。
- `content/taxonomy.json` 缺失时站点按“空分类表”启动（term 类型提示先配置分类表）；文件存在但内容是字面 `null` 或结构损坏则 fail closed。不要用 `null` 表示空表。

## 2. 各字段的合法形态

| 字段 | 结构 | 约束 |
| --- | --- | --- |
| `units` | 对象数组 `{ slug, title, order, overview }` | `slug` 是小写 slug 且唯一；`title`、`overview` 非空字符串；`order` 是 ≥0 的整数 |
| `moleculeTypes` | 对象数组 `{ key, subtypes }` | `key` 是小写 slug 且唯一；`subtypes` 是 slug 字符串数组，同一 type 内不重复 |
| `functions` | 字符串数组 | kebab-case（小写字母/数字/单个连字符），不重复 |
| `conceptCategories` | 字符串数组 | 同上 |
| `tags` | 字符串数组 | 同上 |
| `levels` | 字符串数组 | 只能是 `SL` / `HL` / `BOTH` |
| `resourceKinds` | 字符串数组 | 只能是 `book` / `practice` / `article` |
| `classes` | 数组 | 必须存在且是数组；当前没有编辑端消费者 |

**八个数组都必须存在**，即使为空也要写 `[]`（但空分类表意味着 term 表单无法提交，见第 4 节）。

## 3. 修改流程

1. **写清楚变更清单**：每个被改的值，旧值 → 新值；是新增、重命名还是删除。
2. **批量检查引用**。对每个被重命名或删除的值，在 `content/` 里找出所有引用：

   ```bash
   # 逐个旧值检查（含所有 kind 的 frontmatter）
   grep -rn "old-value" content/

   # 也可以一次检查多个值
   grep -rn -E "old-value|another-old-value" content/
   ```

   确认结果里没有遗漏的文件；重命名时把条目里的旧值同步改成新值，和分类表放在**同一次提交**里。
3. **只做这一次变更**，不要混入无关的内容或代码改动。提交消息写清楚，例如：
   `taxonomy: rename tag eutrophication to eutrophication-case`
4. **构建验证**：

   ```bash
   npm run typecheck
   npm test
   npm run build
   npm run check:samples    # 样例范围的验收守护
   ```

   或一次执行全部：`npm run verify`。

   说明：`check:samples` 在验收期只允许 `sample-*.md`，一旦真实内容入库它会按设计报错；那是脚本的验收期限制（退役它属于部署阶段的工作），不是分类表错误。分类表相关的错误会在 `npm test` 与 `npm run build` 中直接暴露。
5. **提交并推送**，保持一次变更一个提交，方便回滚和审计。

## 4. 上线前后的检查

- 重新打开一个 molecule / concept / case 的新建页，确认 `Units`、`Tags`、`Type`、`Functions`、`Category` 的选项与改动一致。
- 打开受影响条目详情页，确认页面正常渲染（值域校验通过）。
- 如果出现“未找到 taxonomy 值”的错误，说明还有条目引用旧值：用第 3 步的 grep 复查，补一次迁移提交。
- `levels` / `resourceKinds` 虽然在 JSON 里，但同时受代码常量约束（`src/content-engine/types.ts` 的 `LEVELS` / `RESOURCE_KINDS`）。**想新增 level 或 resource kind 不是改 JSON 就能完成的**，需要开发任务同步改代码与前端；不要让内容组员尝试。
- 空分类表（八个数组都为空）时，molecule / concept / case 的新建与编辑页只显示“先配置分类表”的提示，这是预期行为。

## 5. 回滚注意事项

- 坏分类表会让页面 fail loud。先只读确认旧版本内容：

  ```bash
  git log --oneline -5 -- content/taxonomy.json
  git show <sha>:content/taxonomy.json
  ```

- 恢复方式与内容恢复一致：优先向前修复（再提交一次正确版本），或用 `git revert <提交>` 生成一条反向提交。
- **不要改写已推送的历史，也不要强制推送**；回滚后同样执行第 4 节的检查。
- 回滚一次“重命名”时，必须把内容条目和分类表一起恢复到一致状态，否则仍会校验失败。
- 更完整的审计与恢复命令见 [内容恢复指南](content-recovery.md)。

## 6. 明确不做的事

- 不建立 taxonomy 后台编辑器。分类值由负责人通过文件维护，后台表单只读取选项；新增网页管理界面超出当前范围。
- 不在后台表单里提供“自定义值”输入框；需要新值时走本指南的流程。
- 不把分类表改成其他格式或拆成多个文件，除非有专门的设计与迁移方案。
