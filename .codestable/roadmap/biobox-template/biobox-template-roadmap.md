---
doc_type: roadmap
slug: biobox-template
status: active
created: 2026-09-18
last_reviewed: 2026-09-18
tags: [biobox, template, markdown, backend]
related_requirements: []
related_architecture: []
---

# Biobox 通用空模板系统

## 1. 背景

给 IB DP 学物生的同学做考前复习站。痛点是术语库大、没有好用的复习数据库、只能靠个人笔记拼凑还要自己验证。先做一个通用的空模板系统：菜单空壳全撑起来、内容就是 Markdown 文件、组员用可视化后台改完前台就变。模板跑通后再填 U1 真实内容，之后加 Cram 复习动作。对象是新加入想知道接下来在忙什么的人：先搭空架子，再填内容。

## 2. 范围与明确不做

### 本 roadmap 覆盖

- 全菜单空壳：Home / All / Molecules / Concepts / Case Studies / Resources / Support / Search，Units 页存在但显示留白
- 本地后台改一条测试词条：标题 + 一段定义 + 所属单元 + 标签 + 一张图 + 一道例题，改完前台就变
- 空列表提示 + 全英文 + HL / SL 标签区分
- 模糊搜索带联想，打错 eutroph 也能找到 Eutrophication
- 筛选：Molecules 按 Type / Further / Unit / Function，Concepts 按 Unit / Category
- 组员先在共享文档写 U1 的 8 个案例，服务器到了批量导入

### 明确不做

- 不填 U1 真实内容（Extinction 等 8 个案例模板期一个不填，只拿一条测试词条跑通）
- 不做审核流（后台改完即上线，不审）
- 不做收藏 / 掌握程度 / 抽认卡 / 自测（第一版纯内容，Cram 往后放）
- 不写死 Units（考纲以后再定，模板用通用占位留白）
- 不上现成 CMS（WordPress 类不要）
- 不定服务器部署（机器没到位，模板期本地跑，服务器到了另起 feature 套过去）

## 3. 模块拆分（概设）

```
biobox-template
├── content-engine：内容即文件的读写与校验
├── site-shell：全菜单空壳与词条前台渲染
├── search-filter：搜索联想与列表筛选
└── local-admin：本地可视化后台改一条即上线
```

### 模块 A · content-engine

- **职责**：管内容文件怎么存、字段全不全、改错拦不拦。不管长什么样。
- **承载的子 feature**：content-model-skeleton、taxonomy-lock
- **触碰的现有代码 / 模块**：全新，空仓库从零起。

### 模块 B · site-shell

- **职责**：管菜单点得进去、空列表有提示、词条页按固定顺序渲染。不管数据从哪来。
- **承载的子 feature**：menu-shell-rendering
- **触碰的现有代码 / 模块**：全新。

### 模块 C · search-filter

- **职责**：管搜得到、筛得出来。不管后台怎么写。
- **承载的子 feature**：search-fuzzy-suggest、filter-molecule-concept
- **触碰的现有代码 / 模块**：全新。

### 模块 D · local-admin

- **职责**：管组员在网页改一条、保存前台就变。不管部署上线。
- **承载的子 feature**：local-admin-edit-loop
- **触碰的现有代码 / 模块**：全新，模板期限本地。

## 4. 模块间接口契约 / 共享协议（架构层详设）

### 4.1 词条文件协议 content-entry-file

**方向**：local-admin → content-engine → site-shell / search-filter
**形式**：文件协议，内容即 Markdown 文件。

**契约**：

```
路径：content/{kind}/{slug}.md
kind: molecule | concept | case | unit | resource | help
frontmatter 必填：title, slug, kind, units[], level(SL|HL|BOTH), tags[], updatedAt(YYYY-MM-DD)
molecule 加填：type, subtype, functions[]
concept 加填：category
正文固定块：## Definition / ## Diagram / ## Example
图片：public/images/{slug}-*.png，只收 png jpg webp gif，不收 svg
错误：缺少必填字段 build 直接报错；units 引用不存在的 unit 报错；图片缺失只警告不拦
```

**约束**：

- 第一版词条只用这 6 个必填加 kind 专有字段，不加新字段，加字段先回 roadmap update。
- 全英文，HL / SL 只用 level 标签区分，不分目录。
- units 引用的 slug 必须在 taxonomy 里存在，不存在就报错。

### 4.2 分类表协议 taxonomy-file

**方向**：content-engine → site-shell / search-filter / local-admin
**形式**：共享 JSON 文件。

**契约**：

```
路径：content/taxonomy.json
结构：{ units[{slug,title,order}], moleculeTypes[{key,subtypes[]}], functions[], conceptCategories[], levels[SL,HL,BOTH] }
模板期 units 只放：[{slug: unit-placeholder, title: TBD, order: 0}]
后台下拉框只读这份文件，不许手填
错误：词条 type/subtype/function/category 不在表里 build 报错；后台提交不在表里的值直接拒收
```

**约束**：

- 图一的 Type / Further / Function / Category 进模板前锁一版，进模板后冻结，改表走 roadmap update。
- Unit 划分等考纲定了再填，模板期只留 placeholder。

### 4.3 搜索索引协议 search-index

**方向**：content-engine → search-filter
**形式**：构建时生成的 JSON，函数调用读取。

**契约**：

```
路径：public/search-index.json
生成时机：每次 build 由 content 全量生成
结构：[{ slug, kind, title, summary, units[], level, tags[] }]
查询：function searchEntries(query: string): Entry[]，大小写不敏感，前缀加模糊，打错 eutroph 能回 Eutrophication
联想：输入即给 top 6，防抖 150ms
错误：索引缺失搜索框显示空态，不白屏
```

**约束**：

- 联想只要 title 命中就够，正文权重往后放。
- 空态固定三件套：3 个相近推荐 + Clear + Request-term 邮箱链接。

### 4.4 后台保存协议 admin-save

**方向**：local-admin → content-engine
**形式**：本地函数调用写文件。

**契约**：

```
动作：saveEntry({ slug, kind, title, definition, units[], level, tags[], image?, exampleQ? })
成功：写回 content/{kind}/{slug}.md，前台刷新即变
失败：字段不全 / taxonomy 对不上 / 图片格式不对，表单当场报错，不写文件
错误码：400 invalid_field（缺字段或值不在 taxonomy 里），415 bad_image（svg 等拒收），404 entry_not_found（改不存在的 slug）
```

**约束**：

- 模板期只要本地能改能看，不做登录、不做审核、不做回滚。
- 图片只收 png jpg webp gif，svg 直接拒收。

## 5. 子 feature 清单

1. **content-model-skeleton** — 词条文件协议加空目录加一条测试词条能被读出来
   - 所属模块：content-engine
   - 依赖：无
   - 状态：planned
   - 对应 feature：未启动
2. **taxonomy-lock** — 分类表锁一版加后台下拉只读表加对不上报错
   - 所属模块：content-engine
   - 依赖：content-model-skeleton，因为下拉和校验要读词条协议定的字段
   - 状态：planned
   - 对应 feature：未启动
3. **menu-shell-rendering** — 全菜单空壳加空列表提示加词条页固定顺序渲染
   - 所属模块：site-shell
   - 依赖：content-model-skeleton，因为页面要读词条文件协议渲染
   - 状态：planned
   - 对应 feature：未启动
4. **search-fuzzy-suggest** — 模糊搜索加输入联想加空态三件套
   - 所属模块：search-filter
   - 依赖：content-model-skeleton，因为索引由词条文件全量生成
   - 状态：planned
   - 对应 feature：未启动
5. **filter-molecule-concept** — Molecules 按 Type / Further / Unit / Function 筛加 Concepts 按 Unit / Category 筛
   - 所属模块：search-filter
   - 依赖：taxonomy-lock，因为筛选项全读分类表
   - 状态：planned
   - 对应 feature：未启动
6. **local-admin-edit-loop** — 本地后台改一条测试词条保存前台就变
   - 所属模块：local-admin
   - 依赖：taxonomy-lock，因为表单下拉和提交校验全读分类表
   - 状态：planned
   - 对应 feature：未启动

**最小闭环**：第 6 条 `local-admin-edit-loop` 做完后本地后台改一条测试词条 → 出现在 All 和搜索里 → 筛选能筛出来 → 前台能看，Units 留白不动。

## 6. 排期思路

按依赖排：先定文件协议和空架子，再做搜索筛选，最后接后台，因为后台的表单和校验全依赖前面定的协议。最小闭环放第 6 条是有意的：前 5 条都是散件，第 6 条把改、搜、筛、看串成一条线，一演示就知道模板成没成。卡点在 taxonomy 锁表，表一定后面全顺，表不定后面全返工。

## 7. 观察项

- 服务器到了怎么从本地套过去、谁能进后台、改错能否回滚，另起 feature 定，本 roadmap 不管。
- U1 的 8 个案例写法不统一，建议只先填 Eutrophication 一篇定住写法再批量，填内容时另起 feature。
- Cram 复习动作（收藏 / 速记）往后放，另起 roadmap。
