---
doc_type: user-guide
slug: content-entry
component: biobox-admin
status: current
summary: 不需要编程的组员用浏览器登录后台、新建和编辑五种内容的完整步骤
tags: [user-guide, admin, content]
last_reviewed: 2026-09-20
---

# 用浏览器录入内容

这份指南写给只负责内容、不写代码的组员。你只需要一个浏览器，以及负责人给你的网站地址和后台账号。

- 不需要安装任何软件。
- 不需要打开命令行、终端或 PowerShell。
- 遇到报错时不要重复点击保存，先看 [编辑常见问题](editor-troubleshooting.md)。

提交或交给校对者之前，请对照 [编辑核对清单](editorial-checklist.md)。

## 1. 打开网站并登录

1. 在浏览器中打开负责人给你的网站地址。本地运行的站点通常是 `http://localhost:4321/`。
2. 在地址后加上 `/admin` 进入后台，例如 `http://localhost:4321/admin`。如果还没有登录，会自动回到登录页。
3. 输入负责人分配的用户名和密码，点击 `Log in`。
4. 登录后你会看到：
   - `Accounts`：当前有哪些账号；
   - `Content`：已有的全部内容，每一条后面的 `edit` 链接可以打开编辑页；
   - 右上角的 `Log out` 用于退出。

登录注意事项：

- 用户名区分大小写，必须和创建时完全一致。
- 连续输错 5 次密码，账号会被锁定 15 分钟，页面会提示 `Too many failed attempts`。等 15 分钟再试，或请负责人重置密码。
- 忘记密码或还没有账号时联系负责人，不要把自己的密码发到群里或写进内容。

## 2. 新建一条内容

1. 在 `/admin` 点击 `New entry`。
2. 在列表中选择一种类型：

   | 类型 | 用途 |
   | --- | --- |
   | `molecule` | 生物分子，例如磷脂、某类蛋白质 |
   | `concept` | 概念解释 |
   | `case` | 真实案例或现象分析 |
   | `resource` | 外部学习资料（书、练习、文章） |
   | `help` | 帮助页中的问答 |

3. 按下面第 3、4 节的说明填写字段和正文。
4. 点击页面底部的 `Create entry`。

保存成功后会回到这条内容的编辑页，页面不会再显示错误提示；接着按第 7 节检查前台页面。

## 3. 字段怎么填

表单里带 `*` 的字段是必填项，留空会被拒绝。

### 所有类型都有的字段

- `Title`：学生看到的标题，最长 120 个字符。写清楚、可搜索，不要用“第 3 章”这类离开页面就看不懂的标题。
- `Slug`：内容的固定网址片段，例如 `cell-membrane`。
  - 只能用小写字母、数字和单个短横线，最长 60 个字符。
  - 全站唯一：已经有人用过就不能再用。
  - **创建后不能修改**。编辑页会把它锁住；需要改名时先联系负责人。
- `Kind`：内容类型，由你选择的新建入口决定，不用手动填。

### molecule、concept、case 共有的字段

- `Units`：勾选这条内容覆盖的 IB 单元，至少一个。
- `Level`：`SL`、`HL` 或 `BOTH`，三选一。
- `Tags`：勾选合适的标签，至少一个。
- `Sources`：出处，每行一条。格式是 `书名或网站名称 | https://example.com`，网址可以省略，例如：
  `Oxford IB Biology 2023, p.123`
  不要写“网上查到的”这类无法核对的出处。
- `Example question`：两道输入框，分别填 `Question`（题目）和 `Answer`（参考答案），两项都必填。
- `Image`、`Image alt text`、`Caption`：见第 5 节。

### 各类型专属字段

- `molecule` 额外需要：`Type`（下拉选择）、`Functions`（至少勾一个）、`Subtype`（当 `Type` 有细分值时会出现，且必选）。
- `concept` 额外需要：`Category`。
- `resource` 额外需要：`Resource kind`（`book` / `practice` / `article`）、`URL`（必须是 `http://` 或 `https://` 开头的可访问地址）、`Why`（推荐理由，最长 200 个字符）。
- `help` 额外需要：`Order`（整数，数字越小越靠前）。**全站任意两条 help 的 Order 不能相同**，否则保存会被拒绝。

所有下拉框、单选框、勾选框的选项都来自内容类型表（taxonomy）。不要为了绕过限制自己编造 Unit、Tag 或 Category；列表里没有需要的值时，记录下建议并联系负责人统一增加。

## 4. 五种类型的正文块

正文按类型分成固定顺序的区块。每个区块都必须有内容，顺序由系统固定，不能调换、增加或删除。

| 类型 | 正文区块（按顺序） |
| --- | --- |
| `molecule` | `Definition` → `Diagram` |
| `concept` | `Definition` → `Diagram` |
| `case` | `Definition` → `Diagram` → `Background` → `Mechanism` → `Evidence` |
| `resource` | 无正文块，正文留空 |
| `help` | `Answer` |

写作要点：

- `Definition`：能直接用于考试作答的定义。
- `Diagram`：说明学生应该从图中看懂什么；没有配图时也要写清楚该画什么。
- `Background`：案例的背景和前提。
- `Mechanism`：按因果顺序说明过程。
- `Evidence`：可观察、可测量或有来源支持的证据。
- `Answer`：帮助页问答的答案，不要在里面再加 `##` 小标题。

## 5. 图片规则

- 支持 `png`、`jpg`、`jpeg`、`webp`、`gif` 五种格式，扩展名必须是小写。
- 图片大小不超过 1 MB。
- 上传新图片后必须填写 `Image alt text`（一句话描述图片内容，给读屏软件使用）。
- `Caption` 可选，会显示在图片下方。
- 系统会用 slug 自动命名图片文件，不需要你记文件名。
- 编辑已有内容时：
  - 可以上传新图替换旧图；
  - 勾选 `Remove the current image` 会删除旧图；
  - 如果不用图片，请把 `Image alt text` 留空。

不要上传含有个人信息、版权不明或来源不可考的图片。

## 6. 保存

1. 新建时点击 `Create entry`；编辑已有内容时点击 `Save changes`。
2. 如果某个字段有问题，页面会回到表单，并在对应字段下方或表单上方显示英文错误信息。你填过的内容会保留，改完再提交即可。
3. 常见错误和处理办法见 [编辑常见问题](editor-troubleshooting.md)。

保存成功时页面会回到这条内容的编辑页，且不再显示错误提示。

## 7. 保存后的检查

保存后请用浏览器做完这几步：

1. 内容仍然能在 `/admin` 的 `Content` 列表里找到。
2. 打开前台页面（按类型进入对应页面）并核对：
   - `molecule`：`/molecules/<slug>`；
   - `concept`：`/concepts/<slug>`；
   - `case`：`/case-studies/<slug>`；
   - `resource`：`/resources` 中的链接能打开正确的地址；
   - `help`：`/support` 中找到这条问答。
3. 标题和正文显示正确，正文区块顺序与第 4 节一致。
4. 出处、例题都在；例题答案默认隐藏，点击展开后内容正确。
5. 图片能显示，`alt` 和 caption 没有写错。
6. 在 `/all` 页面能找到这条内容。
7. 用页面上的搜索框搜索标题里的关键词，能找到这条内容。

如果第 2 到 7 步有任意一项不对，先不要重复保存，按 [编辑常见问题](editor-troubleshooting.md) 处理，或把内容类型、slug、错误截图和操作时间发给负责人。

> 保存是由系统自动完成的：它会把内容写成 Markdown 文件、记录一次版本并在后台同步。这一步不需要你执行任何命令；如果负责人需要核对记录，可以把上面这些信息发给他。
