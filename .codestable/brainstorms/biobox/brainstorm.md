---
doc_type: brainstorm
slug: biobox
created: 2026-09-18
status: active
summary: 给IB DP生物复习站先做通用空模板，Markdown做底座撑起菜单空架子
tags: [biobox, ib-biology, template, markdown, backend]
---

# Biobox 空模板与整体方向

> 创意空间 | 2026-09-18 | 下一步：cs-roadmap

## 出发点

我是学生，做 Biobox 是为了帮 IB DP 学物生的同学更好地复习学过的内容。IB 生物术语库大、考前要回看，但没有好用的复习数据库，只能靠个人笔记拼凑还得自己验证，效率低。我是编程小白正在学，完全不知道怎么设计。小组里其他人不会编程，需要后台查看和编辑网站内容。目前有三张图的粗思路：整站菜单结构、U1 案例 Tab 草稿、Problem / Target Users 段落。我想先开发一个通用的空模板系统，后续填内容时足够稳定可拓展。

## 聊过的方向

- 菜单结构（来自图一，原样保留做模板空壳）：Search / Home（功能介绍）/ All（全术语）/ Molecules（Type carb protein lipid 等 → Further cytokine receptor phospholipid 等 + Unit + Function energy signaling movement metabolism immune 等）/ Concepts（biodiversity calorie 这类 + Unit + Category ecology cell biology physiology 等）/ Units（每单元 Concepts）/ Case Studies / Resources（Books Practice Questions Articles）/ Support（Contact Help）。
- U1 内容种子（来自图二）：U1 Case Studies 先有 Extinction / Habitat Destruction / Invasive Species / Keystone Species / Eutrophication / Biomagnification / Microplastics / Rewilding 共 8 个，另有 Unit 1 / Overview / PRD / Classes / Tags Tab。模板阶段不填实，全当首批真实词条池。
- 痛点与人群（来自图三）：Problem 段确认——内容重、无有效数据库、笔记不全要验证；Target Users 确认——高中生物、聚焦 IB。
- 后台形态三选：A 可视化改完即上线（选定，组员像填表单改标题正文图片，保存前台就变）；B 要预览加审核（否决，第一版太重）；C 先本地文件顶着（否决，组员不会编程顶不住）。
- 技术底座三选：A 网站 + Markdown 文件（选定，内容即文件、改完自动上线、免费、组员网页改、新手可学）；B 拿共享文档当后台（否决，迁移麻烦）；C WordPress 类现成 CMS（否决，加搜索速记定制会被卡）。
- 空模板验收三选：A 空架子 + 一条测试数据跑通（选定，菜单可点、空列表有提示、一条测试词条出现在 All / 搜索 / 对应分类）；B 后台改一条能上線（放到下一步）；C 筛选搜索先跑通（放到下一步）。

## Grill 共识（2026-09-18 grill-me，已对齐）

- 内容语言与范围：全英文，HL / SL 用标签区分全覆盖。考纲版本以后再定。
- 词条字段（第一版固定）：标题 + 一段定义 + 所属单元 + 标签 + 一张图 + 一道例题。后台表单就按这个长。
- 搜索：模糊搜索带联想，打错 eutroph 也能找到 Eutrophication，模板里直接做。
- 复习动作：第一版纯内容，不做收藏 / 掌握程度 / 抽认卡，以后再加。
- 菜单空壳：Home / All / Molecules / Concepts / Case Studies / Resources / Support / Search 全有空壳，Units 页存在但显示留白。以后填考纲只改字，不改菜单。
- 运行方式：机器还没到位，模板期本地先跑。本地要跑通：空架子 + 本地后台 + 搜索 + 筛选。组员先在共享文档写 U1 的 8 个案例，服务器到了再批量导入，不返工。
- 最小闭环（模板算成的标准）：本地后台改一条测试词条 → 出现在 All 和搜索里 → 筛选能筛出来 → 前台能看。Units 留白不动。

## 当前倾向

倾向于空模板优先：先把上面菜单全做成空壳 + Markdown 底座 + 可视化后台改完即上线，一条测试数据跑通 All / 搜索 / 分类即算成。U1 的 8 个案例和分子概念词条是模板完成后的第一批填充，不进模板验收。之前聊过的三能力切法（浏览与搜索 / 考前速记 Cram / 内容在线编辑）保留，但按新信息重排：第一期只保浏览骨架 + 后台可改，Cram 和筛选深度往后放 roadmap 定顺序。grill 后更新：筛选和搜索都进模板期，Cram（收藏/速记）往后放，Units 留白。

## 已敲定的点

- 约束：我一个人 hold 住 + 组员零代码可改 + 后续稳定可拓展。
- 底座：网站 + Markdown 文件，不引入重后台。
- 后台：可视化改完即上线，不要审核流。模板期先在本地跑通，服务器到了套过去。
- 验收：本地改一条 → All / 搜索 / 筛选 / 前台全跑通，Units 留白，不贪多。
- 内容：英文 + HL/SL 标签，词条 = 定义 + 标签 + 图 + 例题。
- 不做：模板期不填 U1 真实内容、不做审核流、不上现成 CMS、不做收藏和自测、Units 不写死。

## 遗留问题 & 下一步

- taxonomy 还没定死：Molecule Type / Further / Function、Concept Category 以图一为准，Unit 划分等考纲定了再填（模板用通用占位）。
- 后台鉴权与托管还没聊：谁能进后台、改错能否回滚、服务器到了怎么切，这些 roadmap 要定。
- 建议 roadmap 按“模板空壳（含搜索筛选+本地后台） → 服务器套用上线 → U1 填充 → Cram复习功能”排最小闭环。
