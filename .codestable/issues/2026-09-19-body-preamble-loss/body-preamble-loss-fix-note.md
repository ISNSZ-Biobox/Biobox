---
doc_type: issue-fix-note
issue: 2026-09-19-body-preamble-loss
status: fixed
severity: high
tags: [content-engine, markdown, data-loss]
---

# 正文块前文字被静默丢失：修复记录

## 修复

- `src/content-engine/frontmatter.ts`：记录第一个 `##` 前的内容；发现非空文字时抛出 `body` 校验错误。
- `tests/content-engine/frontmatter.test.ts`：新增回归测试，锁定“块前非空文字必须被拒绝”。

## 证据

- 修复前回归测试：1 failed，确认原问题真实存在。
- 修复后专项测试：10 passed。
- 全量测试：258 passed / 15 test files。
- `npm run typecheck`：通过。
- `npm run build`：通过。
- `npm run check:samples`：通过。
- `git diff --check`：通过。

## 范围核对

本次只修改内容解析器、回归测试和 issue 记录；未改变正文块协议、页面渲染或部署行为。

## 后续

该问题已从 Epic 的冻结待处理风险转为已修复，独立提交为 `139c49f 拒绝丢失正文前置内容`。
