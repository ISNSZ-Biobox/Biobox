---
doc_type: user-guide
slug: editorial-checklist
component: biobox-content
status: current
summary: IB Biology 内容作者与校对者共用的简短核对清单
tags: [user-guide, editorial, content]
last_reviewed: 2026-09-20
---

# 编辑核对清单（作者 → 校对者）

这是给 IB Biology 内容作者和校对者共用的短清单。作者提交前先自查一遍，校对者逐项复核；任何一项不通过就退回修改，不要靠猜答案让表单通过。

操作方式见 [内容录入指南](content-entry.md)，报错处理见 [编辑常见问题](editor-troubleshooting.md)。

## 1. 定义（Definition）

- [ ] 第一句就是可以直接用于考试作答的定义，不是背景介绍。
- [ ] 没有未解释的缩写或超出学生水平的术语。
- [ ] 定义与标题一致，没有把两个概念混在一句里。

## 2. 正文块

- [ ] 每个必需区块都有实质内容，没有占位文字或空段落。
- [ ] 区块顺序正确：`molecule` / `concept` 是 Definition → Diagram；`case` 是 Definition → Diagram → Background → Mechanism → Evidence；`help` 只有 Answer；`resource` 没有正文块。
- [ ] 一个区块只解决一个问题，没有把多个主题堆在一起。
- [ ] `Diagram` 写清楚学生该看懂什么（没有配图时也要说明该画什么）。
- [ ] `Mechanism` 按因果顺序写；`Evidence` 是可观察、可测量或有来源支持的证据。

## 3. 出处（Sources）

- [ ] 至少一条出处，且真实存在、可以核对。
- [ ] 格式是 `名称 | https://链接`，网址可省略；每行一条。
- [ ] 引用的页码、年份、版本与出处一致。
- [ ] 没有“网上查到的”“课堂笔记”这类无法核对的来源。

## 4. 例题与答案

- [ ] `Question` 能由本条正文内容支持，不使用正文没解释过的结论。
- [ ] `Answer` 是参考答案而非最终唯一解时，已说明可接受的等价表述。
- [ ] 答案正确、完整，没有把解析过程写成答案。
- [ ] 前台默认隐藏答案，展开后显示的内容与填写一致。

## 5. 图片与 alt

- [ ] 图片格式是 `png` / `jpg` / `jpeg` / `webp` / `gif`，扩展名小写，大小不超过 1 MB。
- [ ] `Image alt text` 用一句话描述图片表达的信息，而不是“一张图片”。
- [ ] 有图就填 alt，没有图时 alt 和 caption 留空。
- [ ] `Caption`（如填写）与图片及正文一致，不重复正文原句。
- [ ] 图片没有个人信息、版权不明或来源不可考的问题。

## 6. Unit / Tag / Level

- [ ] `Units` 至少勾选一个，且确实覆盖本条内容涉及的单元。
- [ ] `Level` 是 `SL` / `HL` / `BOTH` 中正确的一个；标 `BOTH` 前确认 SL 与 HL 学生都适用。
- [ ] `Tags` 至少一个，且都来自现有 taxonomy，没有自造标签。
- [ ] `molecule` 的 `Type` / `Subtype` / `Functions`、`concept` 的 `Category` 与内容一致且来自现有选项。
- [ ] `help` 的 `Order` 是全站唯一值，顺序符合阅读习惯。
- [ ] 需要新的 Unit / Tag 等分类时，已记录建议并交给负责人统一处理，没有自行编造。

## 7. Slug

- [ ] 只用小写字母、数字和单个短横线，最长 60 个字符。
- [ ] 全站唯一，能概括内容（例如 `cell-membrane`），不是 `test1`、`new-entry` 之类的临时名。
- [ ] 已发布内容的 slug 没有被修改；确需改名时先和负责人确认跳转方案。

## 8. 提交前最后一眼

- [ ] 保存后前台页面、`/all` 列表和站内搜索都能找到这条内容。
- [ ] 标题、正文、出处、例题、图片在页面上与后台填写一致。
- [ ] 没有未解决的红色错误提示，也没有把草稿留在表单里。

> 校对者退回时，请写清楚“哪一项、哪一句、改成什么”，不要只写“有问题”。
