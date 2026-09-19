---
doc_type: issue-report
issue: 2026-09-19-empty-image-upload-silently-ignored
status: draft
severity: P3
summary: 编辑页上传 0 字节图片被静默忽略，既不报错也不改图，页面照常显示保存成功
tags: [admin, image, edge-case]
---

# 上传 0 字节图片被静默忽略 Issue Report

## 1. 问题现象

在后台编辑一个带图片的词条时，文件选择框里选一个 **0 字节的 `.png`**，点保存：

- **没有任何错误提示**
- 页面正常跳回编辑页，看起来像保存成功了
- 词条原来的图片**保持不变**
- 但仓库**确实多了一条提交**

同一张表单对其它非法图片都有明确反馈（见备注的对照），唯独 0 字节文件是静默的。

## 2. 复现步骤

1. `npm run dev`，登录后台
2. 打开 `/admin/edit/molecule/sample-phospholipid`（该词条已有图片 `sample-phospholipid.png`）
3. 在 Image 文件框里选择一个 **0 字节** 的 `.png` 文件
4. 点 **Save changes**
5. 观察到：跳回编辑页，**无任何提示**；`Current image` 仍是原图；`git log -1` 显示产生了一条新提交

**复现频率：稳定 100%**

## 3. 期望 vs 实际

**期望行为**：按 DEC-2 的图片规则，空文件应被**拒绝并给出提示**（图片不能为空），且**不落盘**——
与"图片超过 1MB""扩展名非法"这两种情况一样，让用户知道自己选的文件不可用。

**实际行为**：无提示、无拒绝；旧图静默保留，同时产生了一次提交，用户无从知道自己选的文件被忽略了。

## 4. 环境信息

- 涉及模块 / 功能：后台编辑表单的图片上传
- 相关文件 / 函数：**待定**（阶段 2 分析）
  - 已知相关路由：`src/pages/admin/save.ts`
- 运行环境：dev（`npm run dev`）；生产构建未单独复验
- 其他上下文：Node `v26.0.0`；用 `curl` 构造等价 multipart 请求（`imageFile` 为 0 字节）可稳定复现

## 5. 严重程度

**P3 轻微** — 无数据丢失、无安全影响；旧图保留其实不算坏结果，问题在于**用户拿不到任何反馈**，
且它是"图片校验规则"里唯一一条没有出口的分支。

## 备注

以下是验收时的**原始观测**，**未做归因**（归因与修复方案留给阶段 2）：

同一张编辑表单、同一次会话下，各类图片的反馈对照：

| 上传内容 | 页面反馈 |
|---|---|
| 合法 PNG（70B）+ imageAlt | 无错误，保存成功，图片落盘并与内容同一次提交 |
| **1.5MB PNG** | `The image is larger than 1 MB.` |
| `.svg` | `Images must be png, jpg, jpeg, webp or gif, lowercase only, with one extension, and not empty.` |
| `.UPPER.PNG`（大写扩展名） | 同上 |
| `double.png.jpg`（双后缀） | 同上 |
| 无扩展名 | 同上 |
| **0 字节 `.png`** | **无任何提示，静默保留旧图** |

另有一条容易混淆的观测，**与本节问题无关但一并记录**：若提交 0 字节图片的同时**不带**现有的
`image` 隐藏域，页面会显示 `Image alt text could not be accepted.` —— 那是"无 image 却出现 imageAlt"的
字段校验结果，不是空图片被拒的证据。
