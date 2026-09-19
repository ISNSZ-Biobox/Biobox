---
doc_type: issue-report
issue: 2026-09-19-body-preamble-loss
status: reported
severity: high
tags: [content-engine, markdown, data-loss]
---

# 正文块前文字被静默丢失

## 现象

带有必需 `##` 正文块的内容文件，如果在第一个正文块前出现非空文字，内容引擎会成功读取，但这段文字不会进入任何 `Entry.blocks`。

## 复现

对 `concept` 调用 `parseBodyBlocks`：

```md
说明文字

## Definition
Definition text.

## Diagram
Diagram text.
```

## 期望

文件应被拒绝并报告正文结构错误；不能静默丢弃作者输入。

## 实际

`parseBodyBlocks` 仅在 `current !== null` 后收集行，第一个 `##` 前的非空文字被忽略，函数仍返回成功。

## 范围

只修复内容引擎正文解析和回归测试，不改变正文块协议或页面渲染。
