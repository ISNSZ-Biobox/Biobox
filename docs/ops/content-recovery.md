---
doc_type: ops-guide
slug: content-recovery
component: biobox-content
status: current
summary: 负责人用 git log/show/status 审计内容历史并安全恢复的操作说明
tags: [ops, git, recovery, content]
last_reviewed: 2026-09-20
---

# 内容审计与恢复（负责人）

本指南给负责维护 Biobox 仓库的负责人（owner）。内容保存会自动写 Markdown 文件并创建版本记录，因此每次改动都可以在 Git 历史里审计和恢复。

**原则**

- 先只读审计，再动手恢复；每一步都要能解释“改了什么、能不能撤销”。
- 不用任何会丢弃未提交改动、删除未跟踪文件或改写历史的命令；不要强制推送。
- 恢复优先“向前修复”（再提交一次正确的版本），而不是改写已有历史。
- 执行任何写操作前先看 `git status --short`，确认工作区里没有别人的未完成改动。

## 1. 只读审计：先看清状态和历史

以下命令只读，不会改动文件：

```bash
# 工作区当前状态：哪些文件被改过、哪些还没提交
git status --short

# 最近的内容提交（保存固定的消息模板是 content(<kind>/<slug>): create|update by <账号>）
git log --oneline -20

# 某一条内容的完整历史
git log --oneline -- content/molecule/<slug>.md

# 看某次提交具体改了什么
git show <sha> --stat
git show <sha> -- content/molecule/<slug>.md

# 打印某个历史版本的文件内容（不改动工作区）
git show <sha>:content/molecule/<slug>.md

# 某个提交之后，content/ 里所有变化
git diff <sha>..HEAD -- content/
```

判断要点：

- `git status --short` 里出现的未提交改动不是保存产生的：保存是“写文件 + commit + push”一气呵成的，成功后 `content/` 应该是干净的。
- 提交消息里的 `<kind>/<slug>` 就是被改的条目；结合 `git show` 的 diff 可以确认是否是误改。
- 图片和条目在同一个提交里：`public/images/<slug>.<ext>`。

## 2. 保存提示「Git 状态未知」时的处理

后台保存失败并提示 Git 状态未知时，对应两个错误码之一（JSON API 响应的 `code`；HTML 表单只显示英文提示，两者的 `state` 都是 `unknown`，但本地状态不同，不能混为一谈）：

| 错误码 | 含义 | 本地状态 |
| --- | --- | --- |
| `push_state_unknown` | 推送结果无法确认（远端不可达、确认查询失败或超时） | 保存函数**不回滚**：本地提交、内容文件与图片保持保存后原样；只有本次删除的未跟踪 stale 图片会被 best-effort 放回 |
| `rollback_failed` | 保存失败后自动回滚也失败 | 本地 HEAD / index / 工作区都可能停在中间状态，无法断言是否已回到保存前 |

共同点：远端是否已经收到这次提交无法确认。此时：

1. 不要让编辑者重复提交，也不要在后台重试。对 `push_state_unknown` 尤其不要 `git reset` / `git checkout` 掉本地提交——远端可能已经接受了它，本地 reset 会让两侧分叉；也不要为了「看看」而改写历史或强推。
2. **只读诊断，先检查远端再决定动作**（`git fetch` 只更新远端跟踪引用，不改工作区）：

   ```bash
   # 本地状态
   git status --short
   git log --oneline -3
   git show HEAD --stat

   # 远端状态
   git fetch
   git log --oneline --decorate -3
   git log --oneline origin/main..HEAD    # 本地领先远端的提交
   git log --oneline HEAD..origin/main    # 远端领先本地的提交
   ```

3. 按保存提交的固定消息模板 `content(<kind>/<slug>): create|update by <账号>` 对照这次提交，只有三种结论：
   - 提交只在本地：远端没有收到。把内容改到期望状态后按正常流程推送，不要强推。
   - 提交只在远端（或两侧都有）：远端已经接受了这次保存。不要再提交同一内容；按第 3 节把内容对齐到期望状态。
   - 找不到这条提交：这次保存没有落地（`rollback_failed` 时也可能停在中间状态）。按第 3 节把内容恢复到期望状态，再让编辑者重新填写。
4. `push_state_unknown` 的长期事实：保存函数不做回滚、也不重建搜索索引。本地内容文件可能已经写入并提交，但站内搜索索引仍是旧的——前台详情页能看到的新内容，搜索可能暂时搜不到，直到下一次成功保存触发索引重建（或站点重启）。这是前台与搜索的暂时不同步，不是内容丢失；不要靠反复保存去「修」它。
5. 把确认过程和结论（命令输出）记录下来，再回复编辑者。

## 3. 恢复单条内容

**优先做法：通过后台再改一次。** 打开 `git show <sha>:content/<kind>/<slug>.md` 取出想恢复的版本，把其中的内容填回后台编辑页保存。这样会经过完整校验并生成一条新提交，是最安全、最不容易出错的恢复方式。

**需要整文件还原时**，在确认工作区干净、没有别人未提交改动之后：

```bash
# 从指定历史版本恢复单个文件到工作区（只影响这个文件，不提交）
git restore --source <sha> -- content/molecule/<slug>.md

# 仔细核对差异，确认恢复的正是想要的版本
git diff -- content/molecule/<slug>.md

# 用正常的提交流程保存（可按仓库习惯的提交消息）
git add content/molecule/<slug>.md
git commit -m "content(molecule/<slug>): restore from <sha>"
git push
```

- 不要用一次性影响整个工作区的恢复方式；只点名需要恢复的文件。
- 如果 `git push` 因远端更新被拒绝，先 `git pull --rebase` 再推；仍然冲突就停下来人工核对，不要强推。
- 已推送出去的坏改动，用一条新的恢复提交抵消（`git revert <sha>` 也是可接受的向前修复），不要改写已推送的历史。

**条目被误删或改名**：

```bash
git log --oneline --diff-filter=D -- content/molecule/<slug>.md
git show <删除提交>^:content/molecule/<slug>.md
```

把内容取回后，建议通过后台新建/编辑保存，让它重新经过校验，并保持 slug 与图片文件名一致。

## 4. `data/` 不在 Git 里：备份提醒

`.gitignore` 忽略了整个 `data/` 目录，因此：

- `data/users.json`（账号）和 `data/sessions.json`（登录会话）**不进入任何提交**，`git log`、`git show`、`git revert` 都恢复不了它们；`git status` 也不会显示它们的变化。
- 内容本身在 `content/`，图片在 `public/images/`，这两处的历史由 Git 保护；推送成功就是内容的备份。
- `data/` 需要单独备份：定期把 `data/` 复制到安全位置（加密磁盘、密码管理器附件等），不要放进仓库或群里。
- 丢失 `data/` 的后果是账号和登录态丢失，内容不受影响。账号可以用 `node scripts/add-user.ts <username>` 重建，重置密码用 `--reset`；所有人需要重新登录一次。
- 任何情况下都不要把 `data/`、密码或会话文件提交到 Git。

## 5. 与编辑者的配合

- 编辑者报告“状态未知”时，先问清是 `push_state_unknown` 还是 `rollback_failed`，按第 2 节只读确认完再回复，明确告诉他“可以重新提交”或“内容已恢复，请核对”，不要让他自行反复尝试；也不要替他在后台按原样重试保存。
- 恢复完成后，把改动的提交号、恢复的内容和验证结果记录下来，方便下次审计。
- 分类表改动请按 [分类表变更指南](taxonomy-change.md) 执行，不要和内容恢复混在同一次提交里。
