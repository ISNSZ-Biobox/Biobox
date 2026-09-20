---
doc_type: user-guide
slug: editor-troubleshooting
component: biobox-admin
status: current
summary: 内容编辑者遇到登录、字段、图片、保存、Git 状态未知或页面不更新时的下一步
tags: [user-guide, admin, troubleshooting]
last_reviewed: 2026-09-20
---

# 编辑常见问题

这份指南给用浏览器录入内容的组员。它只讲“看到什么、下一步做什么”；所有操作都在浏览器里完成。

排查任何问题的第一步：**不要反复点击保存**。先把页面上的英文提示完整念一遍（或截图），再按下面的对应条目处理。

## 登录失败

| 页面提示 | 含义 | 下一步 |
| --- | --- | --- |
| 没有反应/提示要填字段 | 用户名或密码没填 | 两个框都填满再点 `Log in`。 |
| `That username or password is not right.` | 用户名不存在，或密码错误 | 检查用户名大小写是否和负责人给的一致；确认没有多余空格。 |
| `Too many failed attempts. Try again in 15 minutes.` | 连续输错 5 次被锁定 15 分钟 | 等待 15 分钟再试；或请负责人重置密码。不要换浏览器重复尝试。 |
| 登录后很快又回到登录页 | 会话过期（默认 7 天）或被重置密码吊销 | 重新登录。 |

忘记密码、没有账号、或者账号被别人误锁时，联系负责人处理。不要把密码写进内容或发到群里。

## 字段错误

保存后页面回到表单，并在字段下方或表单上方显示英文错误。常见提示与处理：

- `... is required.`：该字段没填。回到字段补上，特别是 `Units`、`Level`、`Tags`、`Sources`、`Example question`、`Category`、`Type`、`Functions`、`Resource kind`、`URL`、`Why`、`Order`。
- 正文块错误（`Body` 附近）：每个区块都必须有内容，顺序固定。资源类型（`resource`）不能有正文。
- `That slug is already used by another entry.`：slug 全站唯一，换一个没用过的。
- `Slug ... could not be accepted.`：slug 不合规。只能用小写字母、数字和单个短横线，最长 60 个字符。
- `Order` 冲突：`help` 的 Order 全站唯一，换一个没被占用的整数。
- 分类值错误（提示值不在 taxonomy 中）：不要自造值，联系负责人补充分类表或改选现有选项。
- `Subtype` 相关错误：先选 `Type`；有的 Type 没有细分值，此时不要选 Subtype。

错误信息里只要说 `Nothing was saved` 或 `Nothing was written`，就表示这次保存没有写入任何内容，改完再提交是安全的。

## 图片错误

| 提示 | 原因 | 下一步 |
| --- | --- | --- |
| `The image is larger than 1 MB.` | 图片超过 1 MB | 压缩或换一张更小的图再上传。 |
| `Images must be png, jpg, jpeg, webp or gif, lowercase only, with one extension, and not empty.` | 格式不支持、扩展名大写、文件名有多个点或文件为空 | 转成 `png` / `jpg` / `jpeg` / `webp` / `gif`，扩展名改成小写后再上传。 |
| 图片字段报错但文件看起来正常 | 有图但没填 `Image alt text`，或没有图却填了 alt / caption | 有图必须填 alt；没有图时 alt 和 caption 都留空。 |
| 保存后前台不显示图片 | 上传可能没成功 | 回到编辑页看 `Current image` 是否有链接；没有就重新上传。 |

不要上传含个人信息、版权不明或来源不可考的图片。

## 保存失败（远端冲突、网站错误）

先看提示属于哪一种：

- `Someone else changed this file on the server first. Nothing was saved. Reload and try again.`
  别人先改了这条内容。重新加载编辑页，把你这次要改的地方重新改一遍再保存。不要气馁重复点保存。
- `This entry could not be saved. Nothing was written.`
  泛化失败，通常没有写入任何内容。刷新页面确认内容还是原样，再重试一次；仍然失败就记录完整提示并联系负责人。
- 依赖的网络或网站无响应：不要连续提交；记录完整提示并联系负责人确认站点状态，得到确认前不要按原样再试。

## Git / 远端状态未知（最重要的一条）

如果提示里出现下面两类内容之一：

> `The save may have already reached the server, so the remote Git state is unknown. Do not submit this form again. ...`（错误码 `push_state_unknown`）
>
> `The save failed and the automatic rollback also failed, so the local and remote Git state is unknown. Do not submit this form again. ...`（错误码 `rollback_failed`）

含义是：系统在保存时出错，**现在无法确认服务器上最终写入了什么**。你这次提交的内容可能已经写入本地甚至远端，也可能没有。

处理方式：

1. **绝对不要再次提交这张表单**，也不要反复刷新重试——不要把它当成网络慢而“等几分钟再试”。重复提交可能把同一个标题的内容写两份，或覆盖别人的改动。
2. 保留你当前填写的内容：编辑页先不要关闭；如果页面显示 `Draft recovery`，先把内容复制到别处保存。等负责人确认后，再决定是继续编辑还是新建。
3. 记下：内容类型、slug、标题、你填的时间、页面上的完整英文提示（截图最好）。
4. 立刻联系负责人，把上面的信息发给他。负责人会先按 [内容恢复指南](../ops/content-recovery.md) 只读检查本地与远端状态，确认安全后再告诉你下一步。
5. 状态未知时搜索索引可能没有更新：详情页能看到的内容，站内搜索可能暂时搜不到。这是正常的暂时不同步，不要为了让它出现而反复保存。

## 页面不更新

保存成功但前台看起来还是旧的，按顺序检查：

1. 刷新前台页面（必要时强制刷新）。
2. 回到 `/admin`，确认 `Content` 列表里能找到这条内容、编辑页里是你刚保存的内容。
3. 直接打开这条内容的详情地址（molecule → `/molecules/<slug>`，concept → `/concepts/<slug>`，case → `/case-studies/<slug>`），资源看 `/resources`，问答看 `/support`。
4. 用标题关键词在站内搜索一次。搜索在保存后会自动刷新；如果搜不到但详情页能打开，联系负责人检查站点进程。
5. 如果网站是多个人共用的，或者负责人正在部署新版本，你看到旧页面可能只是连到了另一份站点。把地址和现象发给负责人确认，不要重复保存。
6. 本地运行网站的开发者/负责人：确认只有一个 `npm run dev` 进程在运行（见 [开发者快速上手](../dev/team-quickstart.md)），避免连到旧进程。

## 联系负责人时请带上

- 你在哪个网站、哪个页面（URL）。
- 内容类型和 slug，以及出问题时你正在做的操作。
- 完整的英文错误提示或截图。
- 出现问题的本地时间。
- 是否已经刷新过页面、是否重复提交过。

负责人需要的版本与恢复操作在 [内容恢复指南](../ops/content-recovery.md)；分类表相关的问题在 [分类表变更指南](../ops/taxonomy-change.md)。
