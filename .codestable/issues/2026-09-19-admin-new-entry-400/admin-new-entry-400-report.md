---
doc_type: issue-report
issue: 2026-09-19-admin-new-entry-400
status: confirmed
severity: P0
summary: 后台新增条目提交后一律返回 400 Bad request，5 种内容类型全部无法创建
tags: [admin, form, blocking]
---

# 后台新增条目一律 400 Issue Report

## 1. 问题现象

在后台点「新增」、填好合法内容后提交，页面跳到 `/admin/save`，只显示一行纯文本 `Bad request`（HTTP 400）。
条目**没有被创建**：`content/` 下不出现新文件，仓库不产生新提交。

**5 种内容类型的新增入口全部如此**（molecule / concept / case / resource / help）。

对照：**编辑**已有条目一切正常——能保存、能提交、能推送、前台与搜索立即反映。

## 2. 复现步骤

1. `npm run dev`
2. 浏览器打开 `http://localhost:4321/admin/login`，登录（本机 `data/users.json` 里的账号是 `david`）
3. 打开 `http://localhost:4321/admin/new/molecule`
4. 填写任意合法内容（例：title=`Carbohydrates`、slug=`sample-new-carb`、units、level、tags、sources、exampleQ、type=carb、functions、Definition、Diagram）
5. 点 **Create entry**
6. 观察到：跳到 `/admin/save`，页面只有 `Bad request`；`content/molecule/` 下无新文件，`git log` 无新提交

把第 3 步换成 `concept` / `case` / `resource` / `help`，结果相同。

**复现频率：稳定 100%**（5 种 kind 逐一验证；`npm run dev` 与 `npm run build` 后的生产形态 `node dist/server/entry.mjs` **均可复现**）

## 3. 期望 vs 实际

**期望行为**：点 Create entry 后保存成功，跳到新条目的编辑页；`content/{kind}/{slug}.md` 被创建；
仓库产生一条 `content({kind}/{slug}): create by {actor}` 提交；前台与搜索立即可见。

**实际行为**：HTTP 400，页面显示裸文本 `Bad request`；没有任何文件被写入、没有任何提交产生。

## 4. 环境信息

- 涉及模块 / 功能：后台「新增条目」表单（ITEM-6 `admin-edit-loop` 的新增入口）
- 相关文件 / 函数：**待定**（阶段 2 分析）
  - 已知相关路由：`src/pages/admin/new/index.astro`、`src/pages/admin/new/[kind].astro`、`src/pages/admin/save.ts`
- 运行环境：**dev 与 prod 构建均可复现**
- 其他上下文：Node `v26.0.0`、Astro `7.3.3`；远端是真实 GitHub 仓库，本次验收在隔离沙箱副本中进行，未触碰真远端

## 5. 严重程度

**P0 阻塞** — 「新增条目」这条核心功能完全失效，5 种内容类型无一例外。
Epic 整体验收里的**编辑闭环**（组员登录 → 改内容 → 仓库多一个提交 → 前台刷新即变）无法达成。

## 备注

以下为验收时抓到的**原始观测证据**，**未做归因**（归因与修复方案留给阶段 2）：

- 服务端只返回 `400`，响应体就是字符串 `Bad request`，没有更多信息。
- 表单里 `kind` 隐藏域的**渲染值是空的**：
  - `/admin/new/molecule` → `<input type="hidden" name="kind" value>`（5 种 kind 的新增页逐一检查，全部为空）
  - `/admin/edit/molecule/sample-phospholipid` → `<input type="hidden" name="kind" value="molecule">`（正常）
- 用等价的 multipart 请求直接发 `kind=`（空值）可复现同样的 400；把 `kind` 填成正确值后，**同一份请求体**返回 303 且保存成功。
- `tests/` 下**没有任何测试命中后台这些路由**（全仓无 Astro 渲染测试）；`.astro` 文件也不在 `npm run typecheck` 的覆盖范围内。

**附带影响**：仓库里未跟踪的 `docs/dev/team-quickstart.md`（`cs-guide` 产物）正在指导组员「创建内容」，
会在第一步就撞上这个 400。
