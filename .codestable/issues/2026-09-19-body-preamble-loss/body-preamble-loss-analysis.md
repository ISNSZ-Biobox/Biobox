---
doc_type: issue-analysis
issue: 2026-09-19-body-preamble-loss
status: analyzed
severity: high
root_cause_type: data-loss
tags: [content-engine, markdown, data-loss]
---

# 正文块前文字被静默丢失：分析

## 1. 根因

`src/content-engine/frontmatter.ts` 的 `parseBodyBlocks` 只有在 `current !== null` 时才把行写入块缓冲；第一个 `##` 之前 `current` 为空，非空文字被跳过。原有 `stray` 计数统计整段正文行数，因此无法区分“块前文字”和合法块内容，也没有触发错误。

## 2. 风险

编辑者提交带有块前文字的 Markdown 时，文件能够通过解析与渲染，但这段文字永远不会出现在 `Entry.blocks` 或前台页面，形成静默数据丢失。

## 3. 修复方案

在解析过程中单独收集第一个标题前的行；如果其中存在非空行，立即以 `field=body` 报 `ValidationError`。保留合法的空白前缀，保持既有正文块顺序和 resource 空正文语义不变。

## 4. 验收

- 回归测试在修复前失败，证明问题可复现。
- 修复后专项测试通过。
- 全量测试 258/258 通过。
- typecheck、build、check-samples 均通过。
