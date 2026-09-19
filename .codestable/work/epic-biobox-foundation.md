---
epic: ../epics/biobox-foundation.md
phase: executing
approved_revision: 9ea8a28ec5eda111ae3a1b9403c930b629eff37786a398cea04230d60f6b1e67
current_item: ITEM-8
next_action: 按「本地推进顺序」第 1 阶段第 1 步开始——UI 收尾的 guidelines 缺陷清理
blocked_by: null
item_progression: per-item
milestone_commit: authorized
remote_publish: manual
---
## 子项进度

- [x] ITEM-1 content-model-skeleton（里程碑 commit `a25796d`，评审推迟）
- [x] ITEM-2 taxonomy-lock
- [x] ITEM-3 menu-shell-rendering（里程碑 commit `642b8fb`）
- [x] ITEM-4 admin-accounts
- [x] ITEM-5 content-git-writeback（实施完成，检查清单 5 步 / 36 checks 全 done；**变更未提交、改动评审未做**）
- [x] ITEM-6 admin-edit-loop（实施完成，清单 5 步 / 36 checks 全 done；**设计仍为 draft、未经 owner 签字；评审未做**；检查点提交 `7f7f778`）
- [x] ITEM-7 search-fuzzy-suggest（里程碑 commit `6bb7cdf`，与 UI 改造同批提交）
- [ ] ITEM-8 filter-molecule-concept
- [ ] ITEM-9 deploy-vps

## 临时决策与证据

- 2026-09-18：Epic 边界由 owner 定为"只做工程底子"，内容生产列非目标。
- 2026-09-18：部署时机由 owner 定为"全部功能做完再部署"。
- 2026-09-18：**实现（子项开发）模型由 owner 指定为 deepseek v4.1**。因此评审者必须保持异构，不使用 deepseek 系；Epic design review 沿用 `meta/muse-spark-1.3-contributor`。后续每个 ITEM 由 `cs-feat` 执行时使用该实现模型，其审查阶段同样按异构原则选评审者。
- 2026-09-18：设计契约的精度门槛不因实现模型而放宽——子项契约必须写到"换一个模型照着做也不用回来问"的程度。
- 输入材料为 v1 只读历史：`.codestable/roadmap/biobox-template/biobox-template-roadmap.md`、`biobox-template-items.yaml`、`.codestable/brainstorms/biobox/brainstorm.md`。
- 2026-09-18：**git 远端已关联** `origin → https://github.com/ISNSZ-Biobox/Biobox`（owner 提供，private）。
  仅 `git remote add`，**未推送**——按 `remote_publish: manual`，首次推送由 owner 手动执行。
  连带结论：ITEM-5 的外部阻塞解除。另更正先前的说法：契约 ITEM-5 的依赖原文写的是
  「（**测试用临时远端 fixture**）」，故实现与测试本就不需要真远端，只有 ITEM-9 部署才必需。
- 2026-09-18：**推进顺序调整为 ITEM-7 → ITEM-5 → ITEM-6**（原建议 7 → 8 → 5 → 6 作废）。
  理由：ITEM-8 是读侧筛选器、只有 ITEM-9 需要；而 ITEM-5 + ITEM-6 是**组员的线上编辑器**，
  owner 明确优先。ITEM-8 后置。
- 2026-09-18：**ITEM-7 设计获 owner 批准**（`.codestable/features/2026-09-18-search-fuzzy-suggest/`，
  design `status: approved`，checklist 5 步 / 24 checks）。含**一处对 DEC-4 字面的偏离**，owner 已认可：
  DEC-4 写"进程启动时全量构建"，实际采用**首次访问时惰性构建**——效果等价，且构建失败不会导致
  服务器起不来。同批获批准的判断还有：运行中重建失败保留上一版索引、拼写容错只进空态不进主结果、
  联想项用窄类型 `SuggestItem`、联想端点 `GET /search/suggest.json`、无 JS 时渐进增强可提交。
- 2026-09-18：**ITEM-7 实施完成**（commit `6bb7cdf`）。施工中发现并修正的两处自身问题：
  1. 先前用 `<script type="module">` 计数验证「零客户端 JS」是**错的指标**——Astro 的孤岛引导脚本是裸
     `<script>`。正确指标为 `<script>` 标签总数：`/search` 为 2，其余 13 条路由为 0。
  2. 清理命令 `A && B && node ... &` 中 `$!` 取到的是子 shell 而非 node 的 PID，导致 `kill` 后
     node 成为孤儿继续占用 4321，一度误判端点 404 为代码缺陷。已改用受管理后台任务。
  ITEM-7 遗留（已记入其 checklist，未豁免）：手机端 <640px 无可见搜索输入框（Base 的 `hidden sm:block`
  隐藏了头栏输入框，而 /search 页自身也没有输入框，空态却写「Start typing」）；联想下拉用了 shadow-lg，
  与本设计语言「用边框分层、阴影只给按钮」不完全一致。
- 2026-09-18：**ITEM-5 设计写出**（`.codestable/features/2026-09-18-content-git-writeback/`，状态 `draft`）。
  探查确认三件事：**序列化器不存在**（ITEM-1 只做读取；`Entry` 是归一化视图，原始 frontmatter 已被丢弃）；
  **git 集成全无**（全仓库零 `child_process`）；**测试从未建过临时 git 仓库**。故三者均为从零新建。
  待 owner 拍板三项（见设计 §4）：
  - Q1 图片上传是否在 ITEM-5 内（DEC-5 错误码含 413/415、DEC-12 有「无孤儿图片」条款，但可交付清单未列图片）
  - Q2 `intent` 是否作为显式入参——**DEC-5 内部矛盾**：第 198 行「客户端不必声明」与第 199/201 行的
    400 `slug_taken` / 404 `entry_not_found` 无法同时成立，纯存在性推断会让编辑不存在的 slug 成功新建
  - Q3 回滚是否采用 `abortRebase` + `reset --mixed` + 还原目标文件（明确拒绝 `reset --hard`，避免摧毁
    同仓库内他人未提交的改动）
- 2026-09-18：**ITEM-5 设计获 owner 批准**（三项全部按推荐裁定，设计转 `status: approved`）：
  - **Q1 图片上传做进 ITEM-5**（端点支持 multipart；413/415 落地；「编辑时删图残留旧文件」记为已知限制）
  - **Q2 加显式 `intent: create | update` 入参**。**这是对 DEC-5 的契约修订，owner 已认可**：
    DEC-5 第 198 行原文「新建 vs 修改（服务端按文件是否存在判定，客户端不必声明）」与同段第 199 行
    「新建时 slug 已被占用 → 400 `slug_taken`」、第 201 行「编辑入口传入的 slug 不存在 → 404
    `entry_not_found`」三者无法同时成立——纯按存在性推断时，编辑一个不存在的 slug 会被判为新建并
    保存成功，404 永远不可达。裁定：**入参显式声明 intent**；提交信息的 `create|update` 仍由服务端按
    文件是否存在复核，两者不一致时以更严格者为准（create 遇已存在 → 400）。永久 Epic 正文在 active
    期间冻结，故此修订记录在本游标，Epic 若日后重开边界确认时并入 DEC-5。
  - **Q3 回滚用 `abortRebase` + `reset --mixed <preHead>` + 快照还原目标文件**，明确**禁止
    `git reset --hard`**（会连带摧毁同仓库内他人未提交的改动，对要给组员用的机器不可接受）。
    已知限制：假设目标文件在保存前是干净的。

### design review 第 1 轮（reviewer：`meta/muse-spark-1.3-contributor`，创建方式：宿主 subagent）

- 目标版本 SHA-256 `ace1617effaee18aadfec9175e3b20b1f2309b5033c0063e8f41bfd94a3af997`
- 结论：不可以进入 owner 确认环节。10 blocking / 8 important / 3 minor。
- 处理：全部 21 条在本轮修订中处理完毕。
  - B1 taxonomy 可执行契约 → DEC-3 补完整 JSON 结构 + v1 冻结封闭值；ITEM-2 去掉"等"字
  - B2 必填/禁填/自动填打架 → DEC-2 明确服务端只写字段、禁填字段出现即 400、image 改为可选
  - B3 首账号与账号 schema 缺失 → DEC-6 补 users.json schema、`add-user.js` 引导与重置、bcrypt、密码下限
  - B4 改名与 redirect 流程缺失 → DEC-2 定"slug 不可改"；DEC-8 定 redirect 键格式、同 kind 限制、启动校验
  - B5 git 边界与并发未闭环 → DEC-1 补 .gitignore 清单与 data/ 不入库；DEC-5 锁单实例、原子写、提交模板、冲突即回滚
  - B6 索引生成时机矛盾 → DEC-4 锁"启动构建 + 保存后同步重建"；ITEM-6 验收加"保存后可搜索"
  - B7 依赖断裂 → ITEM-1 用空表 stub；ITEM-4 去掉对 ITEM-1 的依赖；ITEM-5 补鉴权/校验接入点与远端外部依赖；ITEM-8 补依赖 ITEM-1/ITEM-3；ITEM-6 改为 5 种类型全覆盖
  - B8 部署不可执行 → DEC-9 锁 Caddy + systemd、给出目录拓扑与 web 根、定义 `update.sh` 步骤与日志方式
  - B9 边界不可判定 → DEC-11 定 `sample-` 前缀 + `sample: true` 机器判据；整体验收改为可计数断言；搜索用例改用 `sample-eutrophication`
  - B10 标识与路由映射缺失 → DEC-2 补 slug 规则与全局唯一域；DEC-8 补 kind↔路由对照表、`/units` 与 `/sections` 区分、参数绑定路由、非法参数行为；共享语言补别名表
  - I1 字段语义不可验 → DEC-2 收紧 sources/exampleQ/order/图片命名规则；排序第二关键字写在 ITEM-7
  - I2 会话与鉴权细节 → DEC-6 补会话存储与重启策略、绝对有效期、登出失效、API 401 / 页面 302 分流、CSRF 头、登录限流
  - I3 设计约束自相矛盾 → DEC-7 修正颜色计数为 8、补 HL/BOTH 徽标规格、断点统一为三段、验收改为抽查+截图
  - I4 异常输入未定义 → DEC-8 定非法参数忽略并回退空态、redirect 校验时机与失败表现、明确无分页
  - I5 页面归属重叠 → ITEM-3 明确只交付静态壳与空态，交互归 ITEM-7/ITEM-8，并写明集成顺序
  - I6 验收模糊 → ITEM-4/5 改为可判定口径
  - I7 ITEM-9 与整体验收重复 → ITEM-9 收敛为部署口径并补前置准入与交接文档
  - I8 错误/安全/迁移契约缺失 → 新增 DEC-12；非目标补"删除词条/多图/分页"
  - M1 DEC-4 未来式条款 → 移除，改为 DEC-4 内只约束 SSR，静态构建列入非目标
  - M2 DEC-10 与 ITEM-9 依赖口径不一致 → DEC-10 改为"全部功能完成后"
  - M3 术语别名未统一 → 共享语言新增别名表
- 修订后重新冻结，进入第 2 轮复审（原 reviewer session 不可恢复，按纪律更换 fresh reviewer，轮次计数不重置）。

### design review 第 2 轮（reviewer：`meta/muse-spark-1.3-contributor`，创建方式：宿主 subagent）

- 目标版本 SHA-256 `4b4a077d912618242fbd550ea3d2b6c7f9b4c7f2a83e08315c4679370b9f37c7`
- 上一轮 21 条全部 `resolved`。
- 新发现：4 blocking（NB1–NB4）、5 important（NI1–NI5）、3 minor（NM1–NM3）。结论仍为"不可以进入 owner 确认环节"。
- 处理：
  - NB1 `subtype` 必填与 carb/protein 空子类矛盾 → DEC-2 改为条件必填；ITEM-2/ITEM-8 验收补空子类行为
  - NB2 ITEM-5 并发验收与 DEC-5"冲突即回滚"矛盾 → ITEM-5 验收改写（后续在第 3 轮由 owner 裁决为全程互斥）
  - NB3 `update.sh` 的"构建前端静态资源"与无 SSG 矛盾 → DEC-4 明确不做 SSG、内容改动不重建、build 仅代码变更时执行；DEC-9 对齐
  - NB4 范围守护误判 `taxonomy.json`/`redirects.json` → DEC-11 判据收紧到 5 个 kind 子目录；ITEM-1 补脚本路径与退出码
  - NI1 索引重建无装配边 → DEC-4 明确 `rebuildIndex()` 由 ITEM-7 提供；ITEM-5、ITEM-6 依赖补 ITEM-7
  - NI2 `sessions.json` 无结构 → DEC-6 补 tokenHash/username/createdAt/expiresAt 与过期判定
  - NI3 跨 kind 字段泄漏未定义 → DEC-2 补字段白名单规则（第 3 轮继续补齐为完整允许集表）
  - NI4 分类表整批改值无通路 → DEC-3 明确走手工批量改文件 + 一次提交；非目标补"分类表编辑界面"
  - NI5 `sample-eutrophication` 与 U1 真实案同名 → DEC-11 补退役规则并记入遗留风险
  - NM1 cytokine/receptor 分流不闭环 → DEC-3 改为"v1 均不收录，需要时按追加规则加值"
  - NM2 图片扩展名未绑定 → DEC-2/DEC-12 统一写死小写 png|jpg|jpeg|webp|gif
  - NM3 中间断点区分不明 → DEC-7 补 768–1023 为"顶栏完整菜单 + 列表 2 列"
- 修订后重新冻结，进入第 3 轮复审（本审查阶段上限 3 轮）。

### design review 第 3 轮（reviewer：`meta/muse-spark-1.3-contributor`，创建方式：宿主 subagent）—— 本阶段末轮

- 目标版本 SHA-256 `5f25dca0b22154ca72c25bd925492b39789c0a9ff99819dabb0e2ddbc0eeea9a`
- 上一轮 12 条：10 条 `resolved`，2 条 `partially-resolved`（NB2、NI3）。
- 新发现：2 blocking（NEW-B1/NEW-B2，含 NB2 余量）、3 important（NEW-I1/I2/I3，含 NI3 余量）、2 minor（NEW-M1/M2）。
- 三轮上限已到，按纪律不再对轮，剩余条目交 owner 裁决。

### owner 裁决（2026-09-18）

| 争议项 | owner 裁决 | 已落盘位置 |
|---|---|---|
| NEW-B2 并发锁范围 | **全程互斥**（临界区 = 步骤 4–6：写文件 + 提交 + 推送）；并发同词条排队全部成功；409 只由外部远端竞争触发 | DEC-5 并发段；ITEM-5 验收 |
| NEW-I2 守护脚本退役 | **Epic 验收后删除** `scripts/check-samples.js`，作为 Epic 完成后第一个运营动作 | DEC-11 脚本退役规则；整体验收标注"仅验收期有效" |
| NEW-I3 新建 / 修改判定 | **界面分两个入口**：新增走 create、slug 占用报 400 `slug_taken` 不覆盖；编辑走 update、slug 不存在报 404 | DEC-5 新建 vs 修改段；ITEM-5、ITEM-6 验收 |
| NEW-B1 / NEW-I1 字段白名单 | 按机械必要性处理：`sample` / `author` / `updatedAt` 计入白名单，补 5 种 kind 完整允许集表 | DEC-2 字段白名单表 |
| NEW-M1 redirect 键值不对称 | 按建议修正为键值都带 kind 且两边 kind 必须相同 | DEC-8 |
| NEW-M2 DEC-10 范围措辞 | 按建议改为"ITEM-1 至 ITEM-8 全部完成后" | DEC-10 |

### owner gate（已通过，2026-09-18）

- 永久 Epic 文档批准版本 SHA-256：`7949c09f21cb607fdeefa03523764aa99ed3130bfe0c96770b970fda3e734372`（412 行，`status: active`）
- 版本控制策略：`item_progression: per-item` / `milestone_commit: authorized` / `remote_publish: manual`
  （`per-item` + `authorized` 为显式逐项暂停策略：每个子项里程碑后暂停，等 owner 看过后继续；远端发布由 owner 手动执行）

### 外部依赖（未就绪会阻塞对应子项）

- **ITEM-5 需要可达的 git 远端**：`git remote -v` 当前为空。保存通路要 push，开工 ITEM-5 前必须补上远端（否则该子项阻塞）。
- **ITEM-9 需要 VPS 与域名**：owner 称近期到位。

---

## 契约变更 #1（2026-09-18）：运行时与框架版本

**起因**：启动 ITEM-1 前做技术选型穿刺，实测 npm 声明的 engines（`astro@7.3.3` = `node >=22.12.0`；`astro@5.18.2` = `18.20.8 || ^20.3.0 || >=22.0.0`；`vitest@5.0.1` = `^22.12.0 || ^24.0.0 || >=26.0.0`），发现两处契约缺口。

**owner 决策**：Node 用 **26**（非 20）。连带结论：Astro 7 要求 Node ≥22.12，锁 20 只能停在 Astro 5，故 26 是使用最新 Astro 的前提。

**变更内容**：
1. 新增 **DEC-13 · 运行时与框架版本**：Node 26.x / Astro 7.x（`output: 'server'`）/ `@astrojs/node`（standalone）/ npm / TypeScript（strict，大版本由 ITEM-1 落定）/ vitest 5.x；声明不使用 content collections；**Astro 脚手架归属 ITEM-3**；补版本一致性的三项强制手段（`engines` + `.nvmrc` + `update.sh` 断言）与核验命令。
2. **DEC-9 目录拓扑修正**：原"web 根 = `/srv/biobox/public/`"改为"Caddy 反代到本机 Node 进程、不直接 serve 目录"；区分 `public/`（源）与 `dist/`（构建产物）；补"`dist/` 不入库、`content/` 不打包进 dist 运行时直读"；`data/` 措辞统一为"不被任何路由或静态目录服务"。
3. **DEC-1 入库清单**补 `package.json` + `package-lock.json`（lockfile 不得 gitignore，`npm ci` 的前提）。
4. **DEC-8** 补静态资源与图片映射：`public/**` 构建复制进 `dist/`，图片 URL 固定 `/images/{slug}.{ext}`，不走 Astro 图片优化。
5. **ITEM-3** 认领 Astro 脚手架并补引 DEC-13，验收补"服务端渲染生效""图片可访问"。
6. **ITEM-1** 设计约束明确只建立与框架无关的工具链。
7. **ITEM-9** 验收改写为封闭断言（禁止集枚举 + 编码/遍历/尾斜杠变体 + 状态码 ∈ {404,403} + 响应体不含密钥内容）。
8. **整体验收**新增"敏感面"与"运行时一致"两条。
9. **遗留风险**新增"工具链是三个新版本叠加"。

### contract review 第 1 轮（reviewer：`meta/muse-spark-1.3-contributor`，创建方式：宿主 subagent）

- 目标版本 SHA-256 `d19705e41a517db25f3ff700be1347a3a11a67f916ab9362b2f365e26ac9fd7c`
- 结论：不可以交 owner 确认。3 blocking / 5 important / 3 minor。
- 处理（本轮修订全部完成）：
  - B1 ITEM-9 安全断言不可判定（含"等"、只测两个 URL、404 过窄）→ 改写为封闭断言（禁止集 + 三类变体 + 状态码集合 + 响应体断言）
  - B2 Astro 脚手架无人认领 → **归 ITEM-3**，ITEM-3 可交付/设计约束补写，ITEM-1 明确只做框架无关工具链
  - B3 `npm ci` 缺 lockfile 依据 → DEC-1 入库清单补 lockfile 并注明不得 gitignore
  - I4 `public/images/` 访问方式未定义 → DEC-8 补静态资源与图片 URL 映射
  - I5 DEC-13 连带结论表述过宽且回退路径漏 vitest → 改为"选 26 系 owner 决策，22.12+/24 亦可；回退 20 则 Astro 与 vitest 联动退版"
  - I6 版本一致性无强制手段、口径不一 → 统一为"大版本相同"，补三项强制手段与核验命令
  - I7 adapter 未锁 → DEC-13 补 `@astrojs/node` standalone + `output: 'server'`
  - I8 工具链风险未记 → 遗留风险新增一条
  - M9 content collections 论证过时 → 改为"经评估不使用（含 Content Layer loader）"，并点名 Markdown 渲染与图片交付归属
  - M10 TS/npm/Vite 基线 → DEC-13 内各自注明口径
  - M11 `dist`/`content` 关系与 `data/` 措辞 → DEC-9 补两句并统一措辞
- 修订后重新冻结 SHA-256 `3db241bca2152ebcfbb114c8f43ab2fda1db39352737dd270253f045a1706a3c`（462 行），进入 contract review 第 2 轮（原 reviewer session 不可恢复，按纪律更换 fresh reviewer；轮次计数不重置）。

### owner 决定（2026-09-18）：契约变更 #1 免评审直接落地

- owner 原话：「这个部分直接改，不要过评审了」。
- 因此 **contract review 第 2 轮中止**（该轮 reviewer 已启动但未产出终态报告，按纪律不计轮次），
  剩余条目由主流程自检处理。
- **主流程自检结果**（评审者本轮拟复核的 7 点）：
  1. ITEM-3 认领脚手架后依赖无需调整（仍只需 ITEM-1，工具链由其建立）：通过
  2. ITEM-9 断言可执行性：`data/` 文件用部署时 `ls` 枚举而非写死；补写"响应体不含密钥"断言的意图说明（防未来返回 200 时漏检）：已修
  3. DEC-1 lockfile 入库与 gitignore 清单无缺口：通过
  4. DEC-2 存储路径 / DEC-8 图片 URL / DEC-9 `public/`→`dist/` 三处一致：通过
  5. 版本一致性三处口径一致（DEC-13 强制手段 / ITEM-9 脚本断言 / 整体验收 `node -v` 比对）：通过
  6. 依赖图仍为 DAG 无环：通过
  7. `output: 'server'` 与 DEC-4"不做 SSG"不矛盾：通过
- **诚实说明**：本轮变更未经独立评审，其正确性由主流程自检承担。若后续 ITEM-1/ITEM-3 实现时发现版本组合问题，按 DEC-13 的回退路径处理（Astro 与 vitest 联动退版并改本 Epic）。
- 契约变更 #1 终版 SHA-256：`a2810aca4f9e1bbd907e6372b79f8fe78e130413bf90f8e4e7be3b702a4b71f1`（464 行），已写入 `approved_revision`。

---

## 契约变更 #2（2026-09-18）：例题单一来源 + 路径笔误

- **起因**：实现 ITEM-1 写样例时发现契约自身冲突——DEC-2 同时要求正文块 `## Example` 与 frontmatter 的 `exampleQ{question, answer}`，同一信息两个来源。
- **owner 决定**：例题只留 frontmatter（原话选择"只留 frontmatter"）。
- **变更**：
  1. DEC-2 正文块改为 `molecule|concept：## Definition → ## Diagram`、`case：## Definition → ## Diagram → ## Background → ## Mechanism → ## Evidence`；新增一句"例题只有一处来源：frontmatter 的 exampleQ，正文不设 ## Example 块"。
  2. ITEM-3 可交付里"case 六块"改为"case 五块"，并注明例题由 frontmatter 渲染、答案默认隐藏。
  3. ITEM-9 安全断言里的路径笔误 `/content/cases/sample-eutrophication.md` 改为 `/content/case/sample-eutrophication.md`（DEC-2 的目录是单数）。
- **评审状态**：按 owner 前一条指示（"这个部分直接改，不要过评审了"）直接落地，**未经独立评审**。

---

## 契约变更 #3（2026-09-18）：设计语言重定（依参考站）

- **起因**：owner 要求"要好看"并提供参考站 `https://www.griffin.com/`，随后指示"直接自己定 UI 和设计语言"。
- **参考分析方法**（可复现）：
  1. 抓首页 HTML → 得到样式表与字体文件清单（`Cambon Light` 衬线 + `Söhne Roman` 无衬线 + `Söhne Mono`）
  2. 下载两份 CSS（207KB + 55KB）→ 提取 CSS 自定义属性：语义色 token、`--radii-*`、`--fontSizes-*`、`--space-*`、断点
  3. 用 `agent-browser`（0.38.1，已安装）对 5 个页面整页截图 + 数张首屏截图，实际观察版式
- **提取到的关键手法**（只借结构，不借品牌资产）：
  - 三段声音字体：衬线大标题 + 无衬线正文 + 等宽小写标签（眉标/导航/按钮均用等宽大写 + 字距）
  - 按钮全用 pill；主按钮浅色填充、次按钮 1px 描边；**用边框而非阴影**分层
  - 圆角阶梯 4/6/8/12/16/pill；间距阶梯跨度大（2 起步到 256）
  - 单一色相做整层 tint（其做法是 umber 4%/7%/10%/13%），暖中性而非冷灰
  - 巨大 display 字号（紧行距、负字距）与极小等宽标签形成对比
- **owner 约束**：白底黑字 + 绿色点缀（不采用参考站的暖色/深色基底）。
- **变更**：重写 **DEC-7** 为完整设计语言（气质 / 16 色 token / 三段字体 / 8 级字阶 / 形状间距 / 组件约定 / 断点 / 无障碍 / 不做深色模式）；`DEC-1` 入库清单由 `public/images/**` 扩为 `public/**`（字体需入库）。
- **评审状态**：owner 指示"直接自己定"，**未经独立评审**。设计质量的实际验证放在 ITEM-3：用 `agent-browser` 逐页截图与 DEC-7 逐条比对，截图即证据。

---

## ITEM-1 执行记录（2026-09-18）

- **状态**：实现完成、验证通过，**尚未提交**（里程碑提交等 change review 结论）。
- **交付**：`src/content-engine/`（7 个模块）、`scripts/check-samples.ts`、`content/`（taxonomy stub + redirects + 5 份样例）、`public/images/`（2 张样例图）、工具链（`package.json` / `.nvmrc` / `tsconfig.json` / `.gitignore` / lockfile）、`tests/`（4 个测试文件）。
- **验证证据**：
  - `npx tsc --noEmit` → 0 错误（含测试）
  - `npx vitest run` → 81 个测试全过（4 个文件）
  - `node scripts/check-samples.ts` → 正常退出 0
  - 端到端反证（在真实 `content/` 上做并已还原）：混入非样例文件 → 退出 1 且点出路径；真实样例删 `title` → 报"字段 title 必须是非空字符串"；正文块顺序打乱 → 报出期望顺序与实际顺序
- **过程中的偏差**：脚本实际名为 `scripts/check-samples.ts`（契约写 `.js`），因为 Node 26 原生执行 TS 且脚本需 import TS 模块。功能一致，待 owner 认可或要求改名。
- **change review**：第 1 轮 reviewer（`meta/muse-spark-1.3-contributor`）被中断、未产出终态报告，按纪律**不计轮次**。
  重跑需要再起一次 subagent（上一轮消耗约 50 万 token），owner 明确提示 token 紧张 → **本轮评审推迟**，
  先做 ITEM-1 里程碑提交。评审可在任意时间对本里程碑的 commit 补做；DEC-7/DEC-13 的实现正确性
  由 `tsc` + 81 个测试 + 端到端反证覆盖，未评审的残留风险记在此处。




## ITEM-2 执行记录（2026-09-18）

- **交付**：`content/taxonomy.json` 写入 DEC-3 的 v1 冻结值（carb/protein/lipid + lipid 细分 phospholipid/steroid；functions 五项；conceptCategories 三项；tags 起步两项；levels；resourceKinds；classes 空位）。
- **生效方式**：值域校验在 ITEM-1 已实现，表非空即自动开启（`strictTable`），本子项只需锁值 + 修一个过时断言。
- **验证**：tsc 0 错误；83 个测试全过（新增 3 个：锁表后值域生效、表外值报字段名、taxonomy 缺列报缺失项）；端到端反证——真实样例 tags 改成表外值 → 报"字段 tags 的值 "not-in-table" 不在分类表 taxonomy 中"，还原后退出 0。

## ITEM-3 执行记录（2026-09-18）

- **交付**：Astro 7 + `@astrojs/node`（standalone，`output: server`）；自托管 Fraunces + Inter（`public/fonts/`，latin 子集，共 116KB）；`src/styles/tokens.css` 落地 DEC-7 全部令牌；`src/layouts/Base.astro`（顶栏 + 汉堡 + 页脚）；`src/components/EntryList.astro`（卡片网格 + 空态）；`src/components/EntryDetail.astro`（锁定段落顺序、出处、藏答案例题、上下篇）；`src/server/{content,routes}.ts`；14 条路由。
- **验证证据**：`astro build` 通过；14 条路由全部 200、坏 slug 返回 404；SSR 生效（响应体即含内容）；桌面 1280×600 与手机 390×844 截图与 DEC-7 逐条比对。
- **截图查出并修掉的三个真 bug**：
  1. 顶栏 9 项在 1120px 下换行（`CASE STUDIES` 折断）→ 缩短为 `CASES` + 等宽 11px + `nowrap` + 收窄搜索框
  2. 详情页眉标重复两行（Base 与 EntryDetail 各渲染一次）→ 删掉组件里那份
  3. 样例图被拉伸成巨大色块（1×1 图撑满 1120px）→ `max-height: 420px` + `object-fit: contain` + 内边距
- **过程中的偏差**：占位图由 1×1 红色改为 800×450 中性灰（`public/images/`），避免演示时看着像报错。
- **未做（属其他子项）**：搜索联想（ITEM-7）、筛选（ITEM-8）、后台（ITEM-4/6）。

## ITEM-4 执行记录（2026-09-18）

- **交付**：`src/server/auth.ts`（账号与会话读写、bcrypt、令牌 hash、限流、过期清理）、`src/server/session.ts`（cookie、CSRF、鉴权分流）、`src/server/atomic.ts`（临时文件 + rename 原子写）、`scripts/add-user.ts`（创建 / `--reset` 交互式 CLI）、`/admin/login`、`/admin`、`/admin/api/{login,logout,session}`、`tests/server/auth.test.ts`（18 例）。
- **验证证据**：tsc 0 错误；**101 个测试全过**；端到端 curl 验证 12 项：未登录 /admin→302、未登录 /admin/api/*→401、错误密码→303?error=bad、正确密码→303 到 /admin、带 cookie 访问 /admin→200、api/session 返回 username 与 7 天后过期、登出缺 CSRF→400、带 CSRF→303、登出后旧 cookie→401、users.json 无明文、sessions.json 只存 tokenHash 无明文令牌、**重启进程后旧 cookie 仍有效**。
- **三个实现决定**（均属填空，未违反 DEC-6）：
  1. 用 `bcryptjs`（纯 JS）而非原生 `bcrypt`——避免 VPS 上装编译工具链；测试断言 cost ≥10 仍成立。
  2. 脚本名 `scripts/add-user.ts`（契约写 `.js`）——与 `check-samples` 同因：Node 26 原生执行 TS。
  3. **CSRF 口径澄清**：登录页是原生表单 POST、此时还没有会话，无法带自定义头 → 登录端点不做 CSRF 校验；登录后的写操作接受 `X-Requested-With: biobox-admin` **或**表单隐藏字段 `_csrf`（同为该值），这样无 JS 也能登出。
- **额外发现（建议记入 attention.md）**：Astro 内置 `security.checkOrigin` 默认开启，对 POST 要求 `Origin` 头，否则 403。浏览器会自带，**非浏览器客户端（curl、将来的脚本）必须显式带 Origin**。
- **本地数据**：`data/users.json` 里有一个验证账号 `david`（密码 `biobox-test-password`）。`data/` 已 gitignore、不入库、不随部署带走。

---

## 契约变更 #4（2026-09-18）：UI 层选型（DEC-13 增列 React + Tailwind + shadcn/ui）

- **起因**：owner 要求「修改 UI、使用现成的 UI 组件库」，随后指定参考站 `medusajs.com`
  与 `glideapps.com`（均来自 saaspo 落地页画廊）。这是新增能力，不是修 bug。
- **owner 决策**（本轮逐条确认）：
  1. 组件库路线：**React + shadcn/ui**（未选 Tailwind 打底自写组件 / daisyUI / 不引组件库）
  2. 参考站：`medusajs.com` + `glideapps.com`（两者结合）
  3. 设计语言基准：**按参考站整体重定**（既非沿用「标本档案」，也非回到旧 DEC-7）
  4. 字体声音：**Inter（正文/UI）+ 等宽标签，不要展示衬线**
  5. 深色模式：**做双模（浅 + 深，跟随系统）**
  6. 改造范围：**先跑一条竖切**（首页 / `/all` 列表 / `/case-studies/[slug]` 详情），验收后再铺开
- **版本穿刺（npm registry 实测，非推测）**：
  - `@astrojs/react@6.0.6`，其 devDependencies 锁定 `astro: 7.3.3`（与本项目版本一致），engines `node >=22.12.0`
  - `react@19.3.0` 落在 `@astrojs/react` 的 peer 范围 `^17.0.2 || ^18.0.0 || ^19.0.0` 内
  - `tailwindcss@4.3.3`；`@tailwindcss/vite@4.3.3` 的 peer 为 `vite ^5.2.0 || ^6 || ^7 || ^8`
  - shadcn/ui 官方文档存在 Astro 安装路径（现有项目需先配 React 集成 + Tailwind v4 + tsconfig `@/*` 别名）
- **变更内容**：DEC-13 增列「UI 层：React 19.x + Tailwind CSS 4.x + shadcn/ui」，并写入交互孤岛原则。
- **影响面**：
  - ITEM-6（后台表单）/ ITEM-7（搜索联想）/ ITEM-8（级联筛选）改用 shadcn/ui 实现，不再手写
  - ITEM-3 已交付的手写 UI 将被竖切结果分批替换
  - `update.sh` 的 Node 大版本断言不受影响（未动 Node/Astro/vitest）
  - tsconfig 需拆分：应用侧走 bundler + DOM + `@/*` 别名，脚本/测试侧保留原 NodeNext 严格设置
- **待办**：DEC-7 见下方「降级记录」——其替换时点与方式由该节规定，**不再记为契约变更**。
- **评审状态**：**未经独立评审**。DEC-13 属运行时契约，按 `cs-epic` 纪律本应走设计评审；
  本次因 owner 已逐条确认选型、且版本事实由 npm registry 实测支撑而直接落地。
  残留风险：新增一个运行时（React）后，「工具链是三个新版本叠加」变为四个，适配器滞后风险上升。

---

## 恢复记录（2026-09-18）：UI 改造**维持**契约地位

- **同日先降级后恢复**：owner 起初同意把 UI 改造移出契约体系，随后改判——
  「还是移入 cs 的 epic 里面，我求稳」。**本节为最终状态**，曾写入的降级内容作废。
- **最终状态**：
  1. UI 改造**留在本 Epic 的契约体系内**：DEC-13 的 UI 层条目已恢复为**完整正式契约**。
  2. 该工作**计入本 Epic 的评审轮次**，按 `cs-epic` / `cs-feat` 原有纪律走，不再声称豁免。
  3. 详细方案与设计方向仍存于本机计划文档（`biobox-ui-rework.md`、`biobox-design-direction.md`）
     作为工作稿；**契约结论以 Epic 与本节为准**。
- **求稳对后续动作的具体改变**：
  - 阶段 2 产出的设计令牌表**不直接落地**，先写成 DEC-7 修订草案交 owner 确认；
  - DEC-7 的替换按契约变更流程走，在本文件登记并冻结版本；
  - UI 竖切完成后需一次 **change review**（异构 reviewer，按 `cs-feat` 审查协议）。
- **代价（如实记录）**：按契约走会增加流程与 token 成本（本 Epic 记录显示一轮 review 约 50 万 token）。
  owner 已知悉并选择承受。

### UI 改造执行记录

- **阶段 0 止血 + 阶段 1 技术栈地基**：里程碑 commit `8ec5479`
  （「UI 基础设施：React + Tailwind v4 + shadcn/ui 接入与 tsconfig 拆分」）。
  - 阶段 0：工作区未提交的「标本档案」设计改动已 `git stash` 保全（`stash@{0}`，未丢弃）。
    该改动与 owner 的字体决定（Inter、无展示衬线）不一致，属被取代状态。
  - 阶段 1：React 19.3.0 + Tailwind v4.3.3 + shadcn/ui 接入完成；tsconfig 拆为应用侧/Node 侧两份；
    shadcn Button 已在首页验证服务端渲染，首页客户端 JS 计数为 0。
  - **未做视觉改动**：设计语言与页面改造属阶段 2/3。
- **阶段 2（进行中）**：产出合并版设计文档——同一份 `*-design.md` 同时承担
  ① 设计令牌表（浅/深两套）② DEC-7 修订草案 ③ 竖切设计与 checklist，避免三份文档漂移。

#### UI checklist 第 7 步完成：guidelines 缺陷清理（2026-09-19）

- **范围**：只做竖切三页（`/`、`/all`、`/case-studies/[slug]`）+ 共享层
  （`Base.astro`、`EntryList.astro`、`EntryDetail.astro`、`ui/button.tsx`、`styles/global.css`）。
- **审查依据**：`web-design-guidelines` 技能现取的规范（`vercel-labs/web-interface-guidelines`），
  按 `file:line` 输出。共修 9 类问题，逐项已核验：
  skip link、`aria-current="page"`（两处导航）、`color-scheme`、`theme-color`（浅/深两条）、
  字体 preload、`scroll-padding-top`、`touch-action`、`autocomplete="off"`（两处搜索框）、
  `translate="no"`、`text-wrap: balance`、`tabular-nums`、`min-w-0`、`break-words`、
  `loading="lazy"`+`decoding="async"`、`transition-all`→`transition-colors`、
  详情页 404 由纯文本改为带 h1 与出路的页面（`Astro.response.status = 404` 保留语义）。
- **如实记录一处未解决**：`EntryDetail.astro:52` 的 `width/height` 从写死的 1120×630 改为
  800×450（与样例图约定一致），但**真实图片尺寸仍是硬编码**——任意尺寸的图片依然会有布局跳动。
  根因是读取路径没有图片尺寸信息，属新增能力，不在本步范围。**记为已知限制。**
- **拒绝扩大范围**：`EntryDetail.astro:75` 的"答案未隐藏"是**功能缺陷**（违反 DEC-2「答案默认隐藏」），
  不是样式问题 → 归入阶段 1 第 2 步的 `cs-issue` 批次，不混进本次 UI 清理。
  另外 3 个详情路由有同样的裸文本 404 问题 → 它们在竖切范围外，本次不动。
- **证据**（实测，非推断）：
  - 构建产物 CSS 含全部新规则：`color-scheme`/`touch-action`/`scroll-padding-top`/`text-wrap`/
    `tabular-nums`/`min-w-0`/`break-words`/`text-balance`/`sr-only` 均命中；
  - 12 条路由全部 200；旧层 `/admin/login` 仍 200 且旧类完好（`stack`/`card`/`meta`）——
    共享层改动未破坏过渡期；
  - HTML 实测：skip link 出现、`href="/" aria-current="page"`、两条 `theme-color`（浅 `#ffffff` /
    深 `#09090b`）、字体 preload、详情页 `width="800" height="450" loading="lazy"`、
    坏 slug 返回 **404 + h1 + 出路链接**；
  - typecheck 0 错误 / 236 测试全过 / `astro build` 通过。
- **踩坑（重复记录过但未生效的教训）**：清理命令写 `cd X && node Y &` 时 `$!` 取到的是**子 shell**
  而非 node 的 PID，kill 后 node 成为孤儿继续占用 4321 —— **与 ITEM-7 记录的坑完全相同**。
  该教训当时只写进了本游标，没进 `.codestable/lessons/`，所以又踩了一次。阶段 2 第 7 步要沉这条。

## 待补评审清单（2026-09-18，**不豁免**）

下列条目**仍欠独立评审**。本清单只登记、不豁免——**求稳的取舍下，欠账应当显式可见，
而不是被一句声明抹平**。补做时机由 owner 定：

| 条目 | 现状 | 建议优先级 |
|---|---|---|
| ITEM-1 change review | token 紧张被推迟；实现侧由 `tsc` + 81 测试 + 端到端反证覆盖 | **高**（它是内容协议，ITEM-6 全面依赖） |
| 契约变更 #4（UI 层选型） | 版本事实由 npm registry 实测支撑，但未经评审 | 中（与阶段 2 令牌表合并评审更省） |
| 契约变更 #3（设计语言重定） | 已被本轮 UI 改造取代，将由新 DEC-7 覆盖 | 低（由新 DEC-7 的评审吸收） |
| 契约变更 #1 第 2 轮 | owner 指示中止 | 低 |
| 契约变更 #2（例题单一来源） | owner 指示直接改 | 低 |

**不受本清单影响的部分**：涉及**信任边界、持久化数据 / schema / 迁移、并发与顺序一致性、
不可恢复的代码外副作用**的变更，一律照原纪律走独立评审——本 Epic 中对应
**ITEM-5**（并发临界区 + git push 副作用）与 **ITEM-9**（安全边界 + 部署不可逆）。

### 2026-09-18 规则变更：先写完全部代码，再评审，最后提交

- owner 指示：「先把所有代码写完再开始 review，然后再提交。到 review 的时候告诉我」。
  自本条起：**不再有中间提交**；剩余代码写完 → 汇总评审 → 才提交。
- **已存在的两个 ITEM-5 中间提交予以保留**（`db08cb3` 第 1-2 步、`364b7da` 第 3-5 步）。
  二者是 owner 上一轮「提交然后继续开发」指示下创建的；**不改写历史**（改写已存在的提交属破坏性操作）。
  它们同时充当 ITEM-5 的冻结评审对象，范围 `6bb7cdf..364b7da`。
- **ITEM-5 change review 第 1 轮：无终态报告**。reviewer（`meta/muse-spark-1.3-contributor`，
  创建方式：宿主 subagent）已跑到验证阶段（自测 176 通过、正准备核验 typecheck 与回滚路径）时被中断。
  按 `cs-feat` 审查协议「终止无报告 → 本轮失败且不计轮次」，**该轮不计入 3 轮上限**，
  于 review 阶段重新发起 fresh reviewer。
- 待评审范围随之扩大为：ITEM-1 + ITEM-5 + ITEM-6 + ITEM-8 + UI 改造（含 UI 阶段 7 清理）。
  具体分批由 owner 在 review 阶段决定。

### 2026-09-19 例外（owner 授权）：检查点提交 `7f7f778`

- **起因**：owner 计划换模型做 review、并把会话/代码带到别处。未提交的 ITEM-6 成果在切换模型或
  执行 rewind / 文件还原时有被覆盖的风险。owner 在「A：先存检查点再切换 / B：留到评审后」中选择 **A**。
- **内容**：ITEM-6 完整实现 + 其设计/清单 + 本游标的进度更新，共 18 文件 1895 行。
- **性质**：**不代表评审通过，也不代表子项完成**（提交消息内已写明）。未推送；
  按 `remote_publish: manual`，首次推送仍由 owner 手动执行。交付前可按需重排或合并。
- **范围限定**：这是「无中间提交」规则的**唯一一次授权例外**，其余仍按该规则执行。
- 提交方式：显式路径 `git add src tests .codestable`——**刻意避免 `git add -A`**，
  否则 16 个工具目录（`.cursor/`、`.claude/`、`.gemini/` 等）与 `skills-lock.json` 会被一并卷入。
  这些目录是否入库由 owner 决定，本次一律不动。

### 本地推进顺序（owner 已确认，2026-09-19）

**前提**：VPS / 域名 / GitHub 推送**暂不考虑**——先在本地全部做完，之后另找部署方案。
因此 **ITEM-9 现在不做**：部署脚本离开目标机器无法验证，写出来等于「没有证据的完成」。

**阶段 1 · 把代码写完**
1. **UI 收尾**：guidelines 缺陷清理（ui-redesign checklist 唯一 pending 步骤；只做竖切页面 + 共享层）
2. **两个功能缺陷走 `cs-issue`**：`search.astro:42`（"Closest terms" 实为未排序前 3 条，对用户失真）、
   `login.astro:15`（`hasUsers` 写死 true，"还没账号"分支成死代码）
3. **小杂项**：`.astro/` 加 `.gitignore` + `git rm --cached`；`KINDS` 三处重复（其中两处在 ITEM-5
   冻结评审对象内）**留给评审处置，本次不动**
4. **DEC-7 正式替换**：先出修订草案交 owner 确认，再按契约变更流程登记冻结（见「恢复记录」）
5. **ITEM-8 筛选器**：设计 → 实现（必须在评测前完成，它已计入待评审范围）

**阶段 2 · 把仓库记忆补齐**（评审者按 cs 纪律必须读 attention.md / lessons/，空着等于没给）
6. `attention.md`：首条为 Astro `security.checkOrigin` 对非浏览器客户端要求显式 `Origin` 头
7. `lessons/`：TS 7 移除 `baseUrl`；令牌命名约定；`validate-yaml.py` 缺 PyYAML 退回内置解析器
8. `ARCHITECTURE.md` 回填「核心概念 / 术语」与「已知约束」

**阶段 3 · 评审（换异构模型，纯本地，不需要远端）**
9. ITEM-1（内容协议，其余全面依赖它）→ 10. ITEM-5 + ITEM-6 → 11. UI 改造 + 契约变更 #4
12. 处理 findings 并复审（沿用同一 reviewer session，每阶段上限 3 轮）

**阶段 4 · 提交**
13. 最终验证（全量测试 + typecheck + build）→ 14. 按语义拆成若干原子提交（仅本地）

**阶段 5 · 等方案与机器**
15. ITEM-9 部署脚本 → 16. 上线（含 `scripts/check-samples.js` 退役）
