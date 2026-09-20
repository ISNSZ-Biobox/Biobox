---
doc_type: dev-guide
slug: team-quickstart
component: biobox-foundation
status: current
summary: 开发者和负责人在本地启动 Biobox、管理账号并本地排错的快速指南；内容组员看 docs/user-guide/
tags: [onboarding, admin, content]
last_reviewed: 2026-09-20
---

# Biobox 组员快速上手

这份文档给需要在本地运行 Biobox、管理账号的**开发者或负责人**使用：安装环境、启动网站、创建账号、本地排错。只负责内容填写和校对的组员**不需要安装任何软件，也不需要执行命令**，直接用浏览器看下面三份指南：

- [内容录入指南](../user-guide/content-entry.md)：登录后台，新建和编辑五种内容，填写字段、图片规则和保存后检查。
- [编辑核对清单](../user-guide/editorial-checklist.md)：作者提交前与校对者复核时逐项对照。
- [编辑常见问题](../user-guide/editor-troubleshooting.md)：登录失败、字段/图片错误、保存失败、远端状态未知、页面不更新时的下一步。

下面第 1 节起的安装、启动和账号操作只面向开发者/负责人；内容组员按上面的指南操作即可。

## 1. 第一次准备

### 安装环境

需要安装：

- Node.js 26.x
- npm
- Git

在项目目录执行：

```bash
node -v
npm -v
git --version
npm ci
```

`node -v` 应该显示 26 开头的版本。项目使用 `package-lock.json` 固定依赖，第一次安装和以后更新依赖都优先使用 `npm ci`。

### 创建后台账号

第一次使用时，在项目目录执行：

```bash
node scripts/add-user.ts your-name
```

按提示输入显示名和密码。密码至少 10 位；密码不会以明文写入文件。

账号和登录会话保存在 `data/`，这个目录不提交到 Git。不要把 `data/users.json` 或密码发到群里。

## 2. 启动网站

在项目目录执行：

```bash
npm run dev
```

然后打开：

- 学生端：`http://localhost:4321/`
- 后台：`http://localhost:4321/admin`

终端出现开发服务器地址后，不要关闭这个终端。停止网站时按 `Ctrl+C`。

如果端口 4321 已被占用，先关闭上一次启动的开发服务器，再重新执行命令。不要同时启动多个 Biobox 进程。

**生产部署必须单实例。** 保存串行锁（`src/server/writeback.ts`）、失败回填 flash（`src/admin/flash.ts`）、搜索索引（`src/server/search.ts`）和登录限流（`src/server/auth.ts`）都是进程内状态；生产环境**禁止** cluster / 多进程 / PM2 多实例等并行运行方式，否则登录态、失败回滚与搜索索引会静默不一致。需要横向扩容前必须先改造这些共享状态。

## 3. 登录后台

1. 打开 `http://localhost:4321/admin`。
2. 输入账号和密码。
3. 登录后可以看到账号列表和内容列表。
4. 点击 `Log out` 退出。

如果忘记密码，在项目目录执行：

```bash
node scripts/add-user.ts your-name --reset
```

## 4. 创建一条内容

### 新建流程

1. 进入 `/admin`，点击 `New entry`。
2. 选择内容类型：`molecule`、`concept`、`case`、`resource` 或 `help`。
3. 填写页面中的字段。
4. 填写页面下方的正文区块。每个区块都必须有内容。
5. 点击 `Create entry`。
6. 保存成功后打开前台页面，检查标题、正文、出处、例题和图片。

### 修改流程

在 `/admin` 的内容列表中点击某条内容旁边的 `edit`。修改后点击 `Save changes`。

`Slug` 是内容的稳定地址，创建后不能修改。需要改名时，不要直接改旧内容的 slug；先和项目负责人确认新的地址和跳转处理。

### 保存前必须知道的事情

- 每条内容的 slug 必须是全局唯一的英文小写地址，例如 `cell-membrane`。
- slug 只能使用小写字母、数字和短横线，最长 60 个字符。
- `Title` 最长 120 个字符。
- 选项只能从页面提供的分类中选择，不要自行输入新的 Unit、Tag 或 Category。
- 保存会生成一次 Git 提交，并尝试推送到远端；保存前确认自己在正确的仓库和分支。
- YAML frontmatter 里可选字段的显式 `null`（例如 `caption: null`，或只留一个空的 `caption:`）会被当成坏值拒绝；要删除可选值就直接删除该字段，而不是写 `null`。
- 当前仓库如果没有可写 Git 远端，后台保存会显示**远端状态未知**：这次内容可能已经在本地提交好了，但系统无法确认是否推送成功，也不会自动撤销。先执行 `git remote -v` 检查；没有输出时不要再次点击保存（重复保存可能产生重复提交），记录页面上的提示并联系项目负责人，由负责人按 [内容恢复指南](../ops/content-recovery.md) 核对本地与远端后再处理。

## 5. 五种内容怎么填写

### `molecule`

用于生物分子。除了通用字段，还要填写：

- `Units`
- `Level`
- `Tags`
- `Sources`
- `Example question` 和答案
- `Type`
- `Functions`
- 可选的 `Subtype`

正文区块顺序固定为：

1. `Definition`
2. `Diagram`

### `concept`

用于概念解释。需要填写通用词条字段和 `Category`。

正文区块顺序固定为：

1. `Definition`
2. `Diagram`

### `case`

用于真实案例或现象分析。需要填写通用词条字段。

正文区块顺序固定为：

1. `Definition`
2. `Diagram`
3. `Background`
4. `Mechanism`
5. `Evidence`

### `resource`

用于外部学习资料。需要填写：

- `Resource kind`
- `URL`
- `Why`

这种类型没有正文区块。`URL` 应该是组员可以访问的资料地址，`Why` 简短说明推荐原因。

### `help`

用于帮助页面中的问答。需要填写 `Order`，正文只填写：

1. `Answer`

`Order` 越小越靠前。需要调整顺序时修改数字，不要在正文里添加额外标题。

## 6. 出处、例题和图片

### Sources

每行一条出处，格式是：

```text
书名或网站名称 | https://example.com
```

网址可以省略：

```text
Oxford IB Biology 2023, p.123
```

### Example question

`Question` 写学生看到的题目，`Answer` 写参考答案。答案会在前台默认隐藏，学生主动展开后才能看到。

题目必须能由正文内容支持。不要把尚未在正文解释的结论直接塞进答案。

### Image

- 支持 `png`、`jpg`、`jpeg`、`webp`、`gif`。
- 文件扩展名使用小写，图片大小不超过 1 MB。
- 上传图片后必须填写 `Image alt text`，用一句话描述图片内容。
- `Caption` 是可选的图片说明。
- 修改时可以上传新图，或勾选 `Remove the current image` 删除旧图。

如果图片上传失败，先检查格式、大小和是否填写了 alt text，不要上传含有敏感信息的图片。

## 7. 保存后的检查清单

每次保存后至少检查：

1. 后台提示保存成功，没有字段错误。
2. 内容详情页能打开，正文区块顺序正确。
3. 图片能显示，alt text 和 caption 没有错。
4. 例题可以展开，答案内容正确。
5. 在 `All` 页面能找到新内容。
6. 用站内搜索搜索标题或关键词，能找到新内容。
7. `git log -1` 显示了这次内容提交。

可以用下面的命令确认最近一次提交：

```bash
git log -1 --oneline
git status --short
```

正常保存后，`git status --short` 不应该出现这次内容修改未提交的文件。

## 8. 内容写作约定

- 面向 IB Biology 学生，用准确、简洁、可复习的英文写内容。
- 一个正文区块只解决一个问题，不要把多个主题堆在同一段。
- `Definition` 先给出可以直接用于考试的定义。
- `Diagram` 描述学生应该从图中看懂的结构或过程；没有图时也要写清楚应画什么。
- `Background` 交代案例发生的环境和前提。
- `Mechanism` 按因果顺序说明过程。
- `Evidence` 写可观察、可测量或有来源支持的证据。
- 不确定的知识先标记并找组内成员复核，不要为了让表单通过而猜答案。

## 9. 常见问题

### 页面打不开

确认 `npm run dev` 仍在运行，并使用终端显示的地址。若仍打不开，停止进程后重新启动。

### 登录失败

确认用户名使用创建账号时的写法，并检查是否输错密码。连续输错多次后会暂时锁定，等待 15 分钟或联系负责人。

### 保存失败并提示远端或 Git 错误

执行：

```bash
git remote -v
git status --short
```

如果没有远端，或工作区有其他人的未完成修改，停止操作并联系负责人。不要使用 `git reset --hard`，也不要强行删除文件。

### 保存失败并提示字段错误

按错误提示回到对应字段。常见原因是漏选 `Units`、`Level`、`Tags`，正文区块为空，slug 不合规，或有图片但没有填写 alt text。

### 忘记密码

由负责人或有本地仓库权限的成员执行：

```bash
node scripts/add-user.ts your-name --reset
```

## 10. 不要做的事情

- 不要提交 `data/`、密码、会话文件或 `.env`。
- 不要直接修改 `package-lock.json`、分类表或内容协议，除非负责人安排了对应开发任务。
- 不要直接删除别人的内容文件。
- 不要在没有确认远端和分支的情况下保存大量内容。
- 不要把真实教学内容继续写在 `sample-*` 样例里；样例只用于验证系统。

遇到不确定的内容问题，先保留草稿并在组内讨论；遇到代码或保存问题，记录完整错误信息、操作步骤和 `git status --short` 输出，再联系负责人。
