---
status: active
created: 2026-09-18
work: ../work/epic-biobox-foundation.md
---
# Biobox 工程底子（可上线、可编辑的最小站）

## 起点

仓库无任何代码。已有输入是 v1 只读历史：`.codestable/roadmap/biobox-template/biobox-template-roadmap.md`、`biobox-template-items.yaml`、`.codestable/brainstorms/biobox/brainstorm.md`。三张原始设计图给出了菜单结构与分类词表；痛点与目标用户已确认为 IB DP 生物考前复习。

## 目标

做出一个能上线、组员能登录改内容、学生能搜能筛的 Biobox 站点工程底子。

## 范围

- 5 种内容类型的文件协议、校验与写入
- 分类表作为筛选、单元、标签的唯一来源
- 全部页面与菜单空壳、标签聚合页、区块占位页
- 设计语言落地
- 账号登录与后台填表编辑，保存写回文件并提交 git
- 模糊搜索与两套级联筛选
- 部署到 VPS：域名 + HTTPS + 进程守护 + 一条更新命令

## 非目标

- **内容生产**：为 U1 及后续单元撰写、校对真实教学内容（见「共享语言与概念边界」）
- 审核流、收藏、掌握程度、抽认卡、自测
- 跨学科通用化（内容类型锁死 IB 生物这 5 种）
- Classes 实现（分类表只留空位）
- 用户注册页、密码找回界面、角色分级
- **删除词条**（需删就手工删文件并提交）
- **一条词条多张图**（每条最多一张）
- 列表分页（v1 内容量小，列表全量渲染）
- 并发合并、回滚界面（回滚用 git 命令）
- **静态站点生成（SSG）与"内容改动触发重建"的流水线**（采用服务端渲染，内容改动不重建，见 DEC-4）
- **分类表编辑界面**（改 taxonomy 走手工改文件 + 一次提交，见 DEC-3）
- 移动端 App、离线 PWA、数据统计埋点
- 成功指标、发布策略、内容生产计划（本 Epic 外，见「遗留风险」）

## 共享语言与概念边界

- **样例内容（在范围内）**：每种内容类型至少一份最小样例，仅用于验证协议、校验与渲染。**机器可判据**：文件名以 `sample-` 开头 **且** frontmatter 带 `sample: true`（两者同时成立）。总量上限 10 份，由检查脚本计数断言。
- **内容生产（不在范围内）**：为 U1 的 8 个案例、分子、概念撰写并校对真实教学内容的全部工作。本 Epic 只保证"组员写内容时不会卡住"，不产出教学内容。
- **通用模板（不在范围内）**：产物是 Biobox 这个站，不是可换学科复用的模板产品。
- **工程底子（在范围内）**：协议、页面、搜索筛选、后台、部署。判据：可直接用代码或自动化验证的东西。

**术语别名表**（全文档统一，不再混用）：

| 本文档用词 | 等同 | 说明 |
|---|---|---|
| `subtype` | Further / 细分 | 分子类型下的二级分类，筛选 UI 上显示为 Further |
| `kind` | 内容类型 | molecule / concept / case / resource / help |
| `units` | Unit | 分类表中的单元名单；**不是** `kind` 的取值 |
| `/units` 路由 | Units 页 | 显示留白的单元页 |
| `/sections` 路由 | Sections 页 | 考试主题层占位页（Coming soon），与 `/units` 不同 |
| `actor` | 编辑者 | 服务端会话中的 username |

## 关键决策

- **DEC-1 · 内容即 Markdown 文件，随 git 版本化，并锁定 git 边界**
  - 入库：`content/**`、`public/**`（含 `images/` 与 `fonts/`）、全部代码与脚本、`package.json` 与 `package-lock.json`。
    **lockfile 必须入库且不得 gitignore**——DEC-9 的 `npm ci` 与整体验收的"可复现安装"依赖它。
  - **不入库**：`data/**`（含 `.env`、`users.json`、`sessions.json`）、`node_modules/`、构建产物。
  - `.gitignore` 必须包含：`data/`、`node_modules/`、`dist/`。
  - 理由：`data/` 含密钥与密码 hash，绝不能入库；git 同时充当内容审计与回滚，不需要自建编辑日志。
  - 代价：账号与会话不在 git 备份范围内，需在部署子项提供手工备份步骤。

- **DEC-2 · 5 种内容类型的字段与正文块（v1 锁定，变更需改本 Epic）**

  ```
  路径：content/{kind}/{slug}.md
  kind：molecule | concept | case | resource | help

  slug 规则：^[a-z0-9]+(-[a-z0-9]+)*$，长度 ≤60，**全局唯一（跨 kind）**
  slug 不可修改：需要改名时新建文件并手工在 redirects.json 加一跳转

  服务端只写字段（客户端传值一律忽略，不报错）：
    author     = 会话 username
    updatedAt  = 保存当日 YYYY-MM-DD

  客户端必填（通用）：title(非空,≤120), slug, kind

  词条类 molecule|concept|case：
    必填 units[]（≥1，值∈分类表）、level(SL|HL|BOTH)、tags[]（≥1，值∈分类表）、
         sources[]（≥1）、exampleQ{question,answer}（两字段均非空）
    可选 image、imageAlt、caption
    规则：有 image 则 imageAlt 必填；无 image 则 imageAlt 与 caption 均不得出现
    molecule 加必填：type（∈分类表）、functions[]（≥1，∈分类表）
    molecule 的 subtype：**仅当该 type 的 subtypes 非空时必填（值∈该 type 的 subtypes）；
                        该 type 的 subtypes 为空时必须不出现**
    concept  加必填：category（∈分类表）
    case     无额外字段

  resource：必填 resourceKind(book|practice|article)、url(http/https)、why(非空,≤200)
  help    ：必填 order（整数 ≥0，help 内唯一）

  字段白名单（作用于落盘文件的**全部**字段；以本表为准，不用"等"兜底）：

    通用（所有 kind）：title, slug, kind, author, updatedAt, sample
      author / updatedAt → 服务端写，客户端传值忽略
      sample             → 只允许出现 `sample: true`；非样例文件不得出现该字段

    molecule：通用 + units, level, tags, sources, exampleQ, type, functions,
              subtype（条件出现）, image?, imageAlt?, caption?
    concept ：通用 + units, level, tags, sources, exampleQ, category,
              image?, imageAlt?, caption?
    case    ：通用 + units, level, tags, sources, exampleQ,
              image?, imageAlt?, caption?
    resource：通用 + resourceKind, url, why
    help    ：通用 + order

    规则：出现本 kind 允许集之外的任何字段 → 400 invalid_field。
    含词条类之间互串（concept 出现 type/subtype/functions；molecule 出现 category；
    case 出现 type/category/resourceKind/url/why/order 等），以及 resource/help 出现
    units/level/tags/sources/image/imageAlt/caption/exampleQ。

  sources 元素：{ label: 非空,≤200；url?: http/https }
    只做"label 非空 + url 格式"的程序校验；"写清页码"是内容规范，不做程序强制

  正文块（顺序固定，不得新增）：
    molecule|concept：## Definition → ## Diagram
    case            ：## Definition → ## Diagram → ## Background → ## Mechanism → ## Evidence
    help            ：## Answer
    resource        ：无正文块
    ## Diagram 块只写图的说明文字；图片路径只由 frontmatter.image 声明（单一来源）
    例题只有一处来源：frontmatter 的 exampleQ（题面 + 答案），正文不设 ## Example 块

  图片：public/images/{slug}.{ext}，每条最多一张
        允许的扩展名（仅小写）：png | jpg | jpeg | webp | gif
        大写扩展名、双后缀（如 .png.jpg）一律拒绝；拒 svg；单文件 ≤1MB
  ```

  - 理由：`sources` 是产品承诺（痛点原文是"学生笔记需要验证"）；图片可选是因为"每条词条都配图"对内容生产不现实；`author/updatedAt` 由服务端写，避免客户端伪造与两处写值打架；`subtype` 条件必填是因为 carb/protein 在 v1 没有细分值，强制必填会让这两类分子永远无法保存。

- **DEC-3 · 分类表是唯一真相来源，且 v1 冻结值封闭**

  `content/taxonomy.json` 完整结构：

  ```json
  {
    "units": [{ "slug": "kebab-case", "title": "非空", "order": 0, "overview": "非空" }],
    "moleculeTypes": [{ "key": "kebab-case", "subtypes": ["kebab-case"] }],
    "functions": ["kebab-case"],
    "conceptCategories": ["kebab-case"],
    "tags": ["kebab-case"],
    "levels": ["SL", "HL", "BOTH"],
    "resourceKinds": ["book", "practice", "article"],
    "classes": []
  }
  ```

  v1 冻结值（来自原始设计图原词，封闭集合，`etc` 不视为值）：

  ```
  moleculeTypes：carb / protein / lipid
  subtypes     ：carb → []；protein → []；lipid → [phospholipid, steroid]
                 （设计图另举 cytokine、receptor 为 Further 示例，v1 均不收录；
                   需要时按追加规则加值：可加为某个 type 的 subtype，或加进 functions，
                   由当次决定并同批跑通构建）
  functions    ：energy / signaling / movement / metabolism / immune
  conceptCategories：ecology / cell-biology / physiology
  tags         ：ecology / eutrophication（v1 起步集合）
  units        ：[{ slug: "unit-placeholder", title: "TBD", order: 0, overview: "TBD" }]
  ```

  - 值对不上 → 构建或保存直接报错（400 invalid_field）。
  - **追加只能加、不能改名**：改名会让已有词条全部报错。
  - **placeholder 换成真实单元属于"改值"**：走**手工批量改文件 + 一次 git commit + 跑通构建**，**不在 `/admin/api/save` 内做**（该接口是单 slug 单提交，v1 不提供批量端点）。这是唯一允许的改值场景，必须整批原子完成。
  - 理由：这是挡组员填错、并让筛选选项不漂移的唯一机制。

- **DEC-4 · 服务端渲染 + 索引在保存后同步重建**
  - Node 常驻进程按请求读取内容目录；**不做静态站点生成（SSG）**，内容改动**不触发任何重建**。
  - `npm run build` 只在**代码变更**时执行（产出服务端程序与客户端资源），与内容改动无关。
  - 搜索索引：进程启动时全量构建到内存；保存成功后由保存流程调用 `rebuildIndex()` 同步重建；读请求直接读内存索引。
  - `rebuildIndex()` 由 **ITEM-7** 实现并导出，保存流程是它的调用方（见 DEC-5 第 7 步）。
  - 因此"保存后可搜索"是确定行为，不依赖任何后台任务。
  - 理由：VPS 上已有常驻进程，SSR 比"静态页面生成 + 保存触发重建"少一整条链路和一类失败模式。

- **DEC-5 · 保存 = 校验 → 原子写文件 → 提交 git → push**

  ```
  POST /admin/api/save
  请求头：X-Requested-With: biobox-admin（CSRF 防护，缺失则 400）
  入参：DEC-2 的客户端可填字段 + kind
       （author/updatedAt 不接受客户端传值）
  服务端流程（顺序固定）：
   1. 鉴权：会话无效 → 401
   2. CSRF 头校验：缺失 → 400
   3. 校验：DEC-2 全部规则（含字段白名单）→ 不过则 400 invalid_field / 413 / 415，不落盘
   4. 原子写：写同目录临时文件后 rename 覆盖 content/{kind}/{slug}.md
   5. 提交：git add + commit，信息模板 `content({kind}/{slug}): create|update by {actor}`
   6. push：失败则 pull --rebase 重试一次；仍失败 → 回滚工作区改动并返回 409
   7. 调用 rebuildIndex() 同步重建搜索索引（ITEM-7 提供，见 DEC-4）
   8. 返回 { ok: true }

  新建 vs 修改（服务端按文件是否存在判定，客户端不必声明）：
    文件不存在 → 新建，提交信息用 create；若生成的 slug 已被占用 → 400 slug_taken，**不静默覆盖**
    文件存在   → 修改，提交信息用 update
    编辑入口（界面上"编辑"按钮进来）传入的 slug 不存在 → 404 entry_not_found

  并发：
    部署为单实例（禁 pm2 cluster / 禁多进程）
    **临界区 = 步骤 4–6 全程互斥**（写文件 + 提交 + 推送），并发同词条的请求排队逐个完成、全部成功
    只有外部来源同时改了同一远端文件时才可能 rebase 冲突 → 一律回滚 + 409，不自动解冲突
  错误码：400 invalid_field（含 slug_taken）/ 401 unauthenticated / 404 entry_not_found /
          409 push_conflict / 413 image_too_large / 415 bad_image
  ```

  - 理由：服务器上两人同时改一条会真丢内容，这是本项目最易翻车处。写后写按后提交覆盖，不合并，丢失靠 git 找回。

- **DEC-6 · 账号、会话与审计**

  ```json
  data/users.json：
    [{ "username": "kebab-or-snake", "displayName": "非空",
       "passwordHash": "bcrypt", "createdAt": "YYYY-MM-DD" }]
    username 规则：^[a-z0-9_-]{3,32}$，唯一
  ```

  - 密码：**锁定 bcrypt**（cost ≥10），长度 ≥10；禁止明文。
  - **首账号引导**：`node scripts/add-user.js <username>`（交互式输入密码）。镜像中没有账号时 `/admin` 显示"先执行该命令创建账号"的提示，不允许网页自助注册。
  - **忘密码**：VPS 本地执行 `node scripts/add-user.js <username> --reset` 覆盖密码。
  - 会话：令牌 32 字节随机，明文只出现在 cookie 中；服务端存 `data/sessions.json`：

    ```json
    [{ "tokenHash": "sha256 十六进制", "username": "...",
       "createdAt": "ISO8601", "expiresAt": "ISO8601" }]
    ```

    比对方式：对 cookie 中的令牌取 sha256 后查找条目；`expiresAt = createdAt + 7 天`，
    **绝对有效期、不滑动续期**；请求时 `now < expiresAt` 才算有效；进程启动时清理过期条目；
    登出即从文件删除该条目；因会话在文件中，**重启进程不掉线**。
  - cookie：`HttpOnly` + `SameSite=Lax` + `Secure`（`localhost` 开发环境例外）。
  - **鉴权分流**：`/admin/api/*` 未登录返回 **401**；`/admin/*` 页面未登录返回 **302** 跳登录页。
  - **CSRF**：所有写操作要求 `X-Requested-With: biobox-admin`（见 DEC-5）。
  - **登录限流**：同一 username 连续 5 次失败锁 15 分钟。
  - 审计与回滚由 git 承担，不另建编辑日志；`actor` 一律取会话，写入 frontmatter `author`。
  - 理由：git 已提供"谁/何时/改了哪条"与回退能力，重造一套日志只增加不一致风险。

- **DEC-7 · 设计语言锁定**（2026-09-18 依参考站重定，见契约变更 #3）

  **气质**：安静的学术编辑器。三段声音——衬线做标题、无衬线做正文、等宽做标签。
  不用渐变、不用彩色插画、不用阴影堆叠；靠字号对比、细边框和留白撑住质感。

  **配色**（白底黑字，绿色只做点缀）

  ```
  底层   canvas         #FFFFFF   页面底
         base           #F7F8F7   次级区块底
         subtle         #F1F3F1   输入框 / 代码底
  文字   ink            #111512   标题与正文
         ink-secondary  #4A524C   副文
         ink-muted      #6B736C   次要信息
         ink-inverse    #FFFFFF   绿色底上的字
  边框   border-subtle  #E4E7E4   卡片 / 分隔线
         border-default #D3D8D4   输入框 / 描边按钮
         border-strong  #B6BEB7   hover / 当前项
  强调   accent         #0F7A4A   链接、主按钮、HL 徽标
         accent-hover   #0B6540
         accent-tint    #EFF7F2   选中态底 / hover 底
  语义   info #1D6FD0 / warning #9A6B00 / danger #B4232A
         只以「文字色 + 同色 10% 底」出现，不做大面积色块
  ```

  规则：颜色只用以上 16 个。**绿色只用于强调**（链接、主按钮、HL 徽标、选中态），
  不得用于大面积背景或装饰；错误提示用 danger，不用绿色。

  **字体**（三种声音，自托管，不发第三方请求）

  ```
  衬线 display：Fraunces（可变字重 300–600）——只用于 h1/h2 与词条标题
  无衬线 body ：Inter（可变字重 400–600）——正文、按钮、导航
  等宽 mono   ：系统栈 ui-monospace / SFMono-Regular / Menlo / Consolas
                ——只用于眉标、徽标、代码、数据
  字体文件：public/fonts/ 下 2 个 woff2（Fraunces、Inter 各一，latin 子集），入库
  ```

  **字阶**（手机 / 桌面）

  ```
  display-xl  36 / 56px  行高 1.05  字距 -0.02em  衬线   首页主标题
  display     30 / 40px  行高 1.10  字距 -0.02em  衬线   页面标题
  h2          24 / 28px  行高 1.20  字距 -0.01em  衬线   区块标题
  h3          20 / 22px  行高 1.30  字距 0         衬线   词条卡片标题
  lede        17 / 18px  行高 1.65  无衬线                导语、定义框首句
  body        16 / 17px  行高 1.70  无衬线                正文（永远 ≥16px）
  meta        14px       行高 1.50  无衬线                次要信息、图注
  label       12px       行高 1.20  字距 0.08em 大写 等宽  区块眉标（如 TERMS / UNIT 1）
  ```

  **形状与间距**

  ```
  圆角  4px 输入框与徽标；8px 小卡；12px 卡片与图；9999px 按钮与 chip
  边框  默认 1px solid border-subtle；hover 换 border-strong；**不用阴影**
        只有浮层（下拉、图放大）用一层 0 4px 16px rgba(17,21,18,.08)
  间距  阶梯 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64
        卡片内边距 20；卡片之间 16；区块之间 48（手机 32）
  容器  内容最大宽 1120px 居中；正文阅读列最大宽 680px；手机左右留白 20、桌面 40
  断点  <640 手机（汉堡 + 列表 1 列）；640–1023 平板（完整菜单 + 2 列）；
        ≥1024 桌面（完整菜单 + 3 列）
  ```

  **组件约定**

  ```
  主按钮  accent 底 + ink-inverse 字，pill，高 44，内边距 0 20
  次按钮  透明底 + 1px border-default + ink 字，pill，高 44
  文字链  ink 字 + 1px 下划线 offset 3px；hover 转 accent
  眉标    等宽大写 12px，字距 .08em，ink-muted，前面加一个 2px 圆点
  卡片    1px border-subtle + 12px 圆角 + 20px 内边距；
          hover → accent-tint 底 + border-strong
  徽标    pill，高 22，等宽大写 11px，字距 .06em
          HL = accent 底 + ink-inverse 字；SL = 透明底 + 1px border-default + ink 字
          BOTH = 一个描边 pill 内写 "SL · HL"
          （用「填充 vs 描边」区分，不再引入第三个颜色）
  输入框  高 44，1px border-default，4px 圆角，focus → 2px accent 外环
  焦点态  2px accent 外环 + offset 2px，全站统一，键盘可达
  空态    眉标 + 一句衬线短句 + 一行例子（禁止只写"暂无内容"）
  动效    只做颜色与边框过渡，120ms ease-out；不做位移与视差
  ```

  **不做深色模式**（owner 明确要白底黑字）；要加需回本 Epic 改契约。

  - 验收方式：ITEM-3 交付后用 `agent-browser` 逐页截图，与本节逐条比对
    （字号、间距、圆角、颜色、列数），截图即证据；**不做全站色值断言**
    （浏览器默认样式与图片会造成误报）。
  - 理由：新手一人维护，先用一套收敛过的规则把质感定住，比"边做边调"省事。

- **DEC-8 · 路由、参数与跳转**

  ```
  路由 ↔ kind 对照：
    /                首页
    /all             全部内容
    /molecules       kind=molecule        ?type=&subtype=&unit=&function=&q=
    /concepts        kind=concept         ?unit=&category=&q=
    /case-studies    kind=case            （无筛选）
    /resources       kind=resource        按 resourceKind 分三组
    /support         kind=help 的 FAQ + 联系邮箱
    /search          搜索结果             ?q=
    /tags/{tag}      标签聚合页（tag ∈ 分类表 tags）
    /units           Units 页（留白）
    /sections        Sections 占位页（Coming soon），与 /units 不同
    /admin           后台（含 /admin/login）

  静态资源：`public/**` 由构建复制进 `dist/`，由 Node 进程作为静态资源提供（Astro 静态复制，非应用路由）
    图片 URL 固定为 `/images/{slug}.{ext}`，对应 DEC-2 的 `public/images/{slug}.{ext}`
    不使用 Astro 的图片优化管线，按原文件交付（DEC-2 已限 ≤1MB）

  参数：非法值（不在分类表的 type/subtype/unit/category/function 等）**忽略该参数并回退到空态**，不返回 400
  参数必须可复制分享、刷新后保持
  无分页（v1）：列表全量渲染；内容超过 500 条时重新评估

  content/redirects.json：{ "{kind}/{旧slug}": "{kind}/{新slug}" }（键与值都带 kind，且两边 kind 必须相同）
    只允许同 kind 内跳转；服务端启动时校验重复键与成环
    校验失败 → 启动失败并指明文件名与出错键
    命中 → 301 跳转
  ```

- **DEC-9 · 部署形态（锁定单一组合）**
  - 反向代理 **Caddy**（自动 HTTPS）；进程守护 **systemd**。不提供 Nginx/pm2 备选。
  - 目录拓扑（服务方式已明确：Caddy 反向代理到 Node 进程，**不直接 serve 文件系统目录**）：
    ```
    /srv/biobox/            git 工作副本（内容 + 代码）
    /srv/biobox/content/    内容源（Markdown + taxonomy.json + redirects.json）
    /srv/biobox/public/     源静态资源（images/、logo 等），构建时复制进 dist
    /srv/biobox/dist/       构建产物（客户端资源 + 服务端入口），由 Node 进程提供
    /srv/biobox/data/       .env、users.json、sessions.json —— 不在 dist 内，且不被任何路由或静态目录服务
    /srv/biobox/scripts/    update.sh、add-user.js、check-samples.js
    ```
    Caddy 只做两件事：把请求反向代理到本机 Node 进程（监听 127.0.0.1 上的端口）+ 自动签发 HTTPS。
    因此"web 根"这个概念在本站不适用——可访问面完全由 Node 进程的路由决定。
    补充说明：`dist/` 不入库，由 VPS 上执行 `npm run build` 生成；`content/` **不打包进 dist**，
    运行时由进程直读（见 DEC-4）；`data/` 不进 `dist/`，也不被任何路由或静态目录服务。
  - 环境变量（放 `/srv/biobox/data/.env`，不入库）：`SESSION_SECRET`、`GIT_REMOTE`、`GIT_TOKEN`(或 SSH_KEY)、`CONTACT_EMAIL`、`SITE_URL`
  - 更新命令（唯一入口）：`sudo /srv/biobox/scripts/update.sh`
    步骤：`git pull` → `npm ci` → `npm run build`（产出服务端程序与客户端资源，**不是**静态页面生成，见 DEC-4）→ `systemctl restart biobox`
    **纯内容改动不需要执行本命令**（服务端渲染直接读文件）
  - 日志：`journalctl -u biobox`；启动失败必须打印明确原因，不允许静默退出。
  - 备份：git 远端为主备份；`data/` 因不入库，需手工备份（步骤写入交接文档）。
  - 交接文档：本子项交付物之一，含目录拓扑、更新命令、日志查看、账号增改、`data/` 备份步骤。

- **DEC-10 · 部署时机**：**ITEM-1 至 ITEM-8 全部完成后**再部署，上线即完整版（协议、页面、后台、搜索、筛选都已就绪）。

- **DEC-11 · 样例内容机器可判据与退役规则**
  - 判据：文件名以 `sample-` 开头 **且** frontmatter 带 `sample: true`（两者同时成立才算样例）。
  - 范围守护脚本 `scripts/check-samples.js` 断言：`content/{molecule,concept,case,resource,help}/` 下除 `sample-*.md` 外**没有其他 `.md` 文件**（`content/taxonomy.json`、`content/redirects.json` 不在检查范围）。
  - 样例总数 ≤10。
  - 验收用例一律使用样例：slug `sample-eutrophication`、标题 `Eutrophication`（验证 `eutroph` 模糊命中）。
  - **退役规则**：首次录入与样例同名的真实词条时，**必须在同一次变更中删除对应样例并提交**；此后该验收用例由真实词条承接。
  - **脚本退役规则**：`scripts/check-samples.js` **只在本 Epic 的验收期有效**；Epic 验收通过后即**删除该脚本**（连同验收清单里的对应条目），这是 Epic 完成后的第一个运营动作。不删的话，第一条真实内容永远无法入库。
  - 理由：`Eutrophication` 本身就是 U1 首批真实案例之一，样例与真实内容必然同名，必须显式规定退役动作，否则二者会长期并存。

- **DEC-12 · 数据与安全底线**
  - `taxonomy.json` / `users.json` / `sessions.json` / `redirects.json` 解析失败 → **启动失败并指明文件与位置**，不带着坏数据继续跑。
  - 路径白名单：`slug` 必须匹配 DEC-2 正则；图片名只允许 `{slug}.{ext}`，`{ext}` 取 DEC-2 允许的小写扩展名集合；任何拼出的路径必须落在 `content/` 或 `public/images/` 之内（防目录穿越）。
  - 写文件一律"临时文件 + rename"原子替换。
  - 删除不在范围内，因此不产生孤儿图片；改名不在范围内，也不产生孤儿文件（改名走新建 + 跳转）。

- **DEC-13 · 运行时与框架版本（锁定，变更需改本 Epic）**

  ```
  Node      ：26.x（**大版本相同**即可，补丁可漂；本机与 VPS 一致）
  框架      ：Astro 7.x（`output: 'server'`，服务端渲染）
  Adapter   ：@astrojs/node（与 Astro 7 同代版本，standalone 模式）
  包管理器  ：npm（随 Node 26 自带，满足 Astro 的 npm >=9.6.5；实际版本以 lockfile 为准）
  语言      ：TypeScript（大版本由 ITEM-1 落定，tsconfig 开启 strict）
  测试      ：vitest 5.x（Vite 为传递依赖，由 npm 解析）
  脚手架归属：**Astro 脚手架由 ITEM-3 建立**；ITEM-1 只建立与框架无关的工具链
  ```

  - 依据（2026-09-18 实测 npm 声明的 engines）：
    `astro@7.3.3` 要求 `node >=22.12.0`；`astro@5.18.2` 要求 `18.20.8 || ^20.3.0 || >=22.0.0`；
    `vitest@5.0.1` 要求 `^22.12.0 || ^24.0.0 || >=26.0.0`。
  - **选 26 是 owner 决策，不是唯一可行**：Node 22.12+ 与 24 也能满足上述组合。
    真正的硬约束是下界——**若回退到 Node 20，Astro 与 vitest 都必须同步退版**
    （Astro 退回 5.x，vitest 退回 4.x 或更低），因此本决策与 DEC-9 的机器要求绑定、必须同时变更。
  - **版本一致性的强制手段**（三者齐备，不靠自觉）：
    1. `package.json` 的 `engines.node` 声明与 `.nvmrc`（内容 `26`）；
    2. `scripts/update.sh` 启动前断言当前 `node -v` 大版本为 26，不符则打印原因并退出非 0；
    3. 核验命令：两端各执行 `node -v`，比对大版本一致。
  - **不使用 Astro 内置的 content collections**（含 Content Layer 自定义 loader）：内容固定在仓库根
    `content/`，读取与校验由项目自有模块实现（DEC-2 的字段白名单、DEC-4 的运行时直读）。
    Markdown 渲染（把 `## 块` 正文转为 HTML）归 ITEM-3，使用 Astro 的 Markdown 渲染能力即可；
    图片不走优化管线，按 DEC-8 的静态映射原样交付。
  - 理由：本机与 VPS 版本一致，避免"本机可跑、服务器不可跑"；框架与 adapter 写进契约，
    使 ITEM-3 与 ITEM-9 有确定的实现目标。
  - **UI 层（2026-09-18 纳入契约）**：
    React 19.x + Tailwind CSS 4.x（经 Vite 插件接入）+ shadcn/ui（组件源码复制进仓库，非运行时依赖）。
    接入方式：`@astrojs/react` 集成 + `@tailwindcss/vite`。**交互孤岛原则**：UI 层组件只用于需要
    交互的界面（后台表单、搜索联想、筛选器），内容页保持服务端渲染、零客户端 JS。
    版本事实与选型过程见 work 游标的「契约变更 #4」；owner 于同日决定**不降级、维持契约地位**，
    见「恢复记录」。

## 子项契约

- **ITEM-1 · content-model-skeleton**（owning skill：`cs-feat`）
  - 可交付：5 种内容类型的读取与校验落地（DEC-2 全部规则，**含字段白名单**）、`content/` 目录树、`redirects.json` 读取与启动校验（DEC-8）、每类型 1 份 `sample-*` 通过校验、范围守护脚本 `scripts/check-samples.js`（DEC-11；合规退出码 0，违规退出码 1 并打印违规文件路径；该脚本按 DEC-11 在 Epic 验收后删除）。
  - 依赖：无。**分类表读取接口先以空表 stub 接入**（空表时只检查"非空/格式/正文块/白名单"，不检查"值∈分类表"），ITEM-2 落地后由 ITEM-2 打开值域校验。
  - 验收要点：合法样例全部读出且字段完整；每类非法输入各有一条失败证据且错误信息指出具体字段（缺必填、正文块顺序错、跨 kind 字段泄漏、有 image 无 imageAlt、slug 不合规、非法图片扩展名）；redirect 重复键与成环各有一条启动失败证据；`check-samples.js` 合规时退出码 0、混入非样例文件时退出码 1 并打印路径。
  - 设计约束：按 DEC-2、DEC-8、DEC-11、DEC-12、DEC-13（本子项只建立**与框架无关**的工具链：Node 26 + npm + TypeScript + vitest + lockfile；Astro 脚手架归 ITEM-3）。

- **ITEM-2 · taxonomy-lock**（`cs-feat`）
  - 可交付：`content/taxonomy.json` 按 DEC-3 的完整结构落地，写入 DEC-3 所列 **v1 冻结值**；打开值域校验；placeholder 单元可被词条引用。
  - 依赖：ITEM-1（复用其读取与校验装配点）。
  - 验收要点：样例词条的 type/functions/category/tag/unit 全部对上；`lipid` 样例带 `subtype` 通过、`carb` 样例**不带 `subtype`** 也通过、`carb` 样例强行带 `subtype` 被拒；故意填表外值被拦并报出字段名；分类表结构缺字段时启动失败。
  - 设计约束：按 DEC-3、DEC-12。追加只能加不能改名；placeholder→真实单元属于"改值"，走手工批量改文件 + 一次提交，不在保存接口内做。

- **ITEM-3 · menu-shell-rendering**（`cs-feat`）
  - 可交付：设计语言落地（DEC-7）、**Astro 7 脚手架**（安装 Astro、`@astrojs/node` adapter、`astro.config`、SSR 入口、Markdown 渲染管线）、顶栏与汉堡、全部路由的**静态壳与空态**（DEC-8 全部路由，含 `/units` 留白页与 `/sections` 占位页、`/tags/{tag}` 聚合页）、详情页固定段落顺序（case 五块、出处展示、例题由 frontmatter 渲染且答案默认隐藏）、响应式三段。
  - 依赖：ITEM-1（按 DEC-2 渲染；工具链由 ITEM-1 建立）。
  - 边界：**本子项只交付静态结构与空态，不含搜索框的联想逻辑、不含筛选器交互逻辑**（分别归 ITEM-7、ITEM-8）；集成顺序为 ITEM-3 → ITEM-7 → ITEM-8。
  - 验收要点：全部路由可打开且不报错；服务端渲染生效（查看响应体即有内容，非空壳）；无内容页显示"说明 + 例子"；`sample-*` 词条按固定顺序渲染（含出处块）；图片经 `/images/{slug}.{ext}` 可访问；`redirects.json` 命中项返回 301（构造一条样例跳转验证）；手机 1 列、平板 2 列、电脑 3 列各抽一屏截图比对；颜色与间距按 DEC-7 清单抽查通过。
  - 设计约束：按 DEC-7、DEC-8、DEC-11、DEC-13。

- **ITEM-4 · admin-accounts**（`cs-feat`）
  - 可交付：`users.json` 与 `sessions.json` 读写、`scripts/add-user.js`（创建与 `--reset`）、登录/登出、文件式会话、`/admin` 保护与鉴权分流（API 401 / 页面 302）、登录限流、CSRF 头校验。
  - 依赖：无（**不依赖 ITEM-1**：账号数据在 `data/`，与内容目录无关）。
  - 验收要点：未登录访问 `/admin` 得 302、访问 `/admin/api/*` 得 401；正确密码登录成功、错误密码被拒；连续 5 次失败后锁 15 分钟；登出后条目从 `sessions.json` 删除且旧 cookie 失效；重启进程后仍保持登录；`expiresAt` 超过 7 天的条目在启动时被清理；`users.json` 内无明文密码；缺 CSRF 头的写请求被拒。
  - 设计约束：按 DEC-6、DEC-12。

- **ITEM-5 · content-git-writeback**（`cs-feat`）
  - 可交付：保存的持久化通路——鉴权接入点、校验调用点、原子写、git 提交（固定模板）、push 与 `pull --rebase` 重试、失败回滚并返回 409、单实例并发串行化、调用 `rebuildIndex()`（步骤 7）。
  - 依赖：ITEM-1（落字段）、ITEM-4（鉴权接入点）、**ITEM-7**（调用其导出的 `rebuildIndex()`，见 DEC-4）。
    **外部依赖：一个可达的 git 远端**（测试用临时远端 fixture）。
  - 验收要点：保存后仓库出现一个符合模板的提交；新建走 `create`、修改走 `update`；新建时 slug 已被占用返回 400 `slug_taken` 且原文件未被改动；远端不可达时返回明确失败且工作区无残留改动（`git status` 干净）；外部 clone 先推送同一文件时本侧返回 409 且不自动解冲突；**同一 slug 串行写 N 次得到 N 条提交**；**并发写同一 slug 的 N 个请求全部成功（互斥排队）并得到 N 条提交**，不允许出现 500、脏工作区或文件不可解析。
  - 设计约束：按 DEC-5、DEC-12；部署为单实例（禁 pm2 cluster）。

- **ITEM-6 · admin-edit-loop**（`cs-feat`）
  - 可交付：登录后按 kind 呈现对应表单（**5 种类型全覆盖**：词条类含 units/level/tags/sources/image/exampleQ 与条件出现的 subtype；resource 含 resourceKind/url/why；help 含 order），保存走完整通路，前台刷新即变，保存后可被搜索命中。
  - 依赖：ITEM-2（下拉与值域校验读分类表）、ITEM-4（身份与 CSRF）、ITEM-5（保存通路）、**ITEM-7**（保存后索引重建与"保存后可搜索"验收）。
  - 验收要点：5 种类型各改一条 `sample-*` 并成功保存；**新增入口**能创建一条新 `sample-*`（提交信息为 `create`），slug 已被占用时报错且不覆盖；**编辑入口**传不存在的 slug 返回 404 并提示"找不到"；前台立即反映改动；保存后**同一进程内立即可被搜索命中**（DEC-4 索引重建）；`carb` 类分子的表单不显示 subtype 输入；非法值保存被拒且不落盘、错误信息指出字段；`author` 与 `updatedAt` 由服务端正确写入（客户端传值被忽略）。
  - 设计约束：按 DEC-2、DEC-4、DEC-5、DEC-6、DEC-12。

- **ITEM-7 · search-fuzzy-suggest**（`cs-feat`）
  - 可交付：内存索引构建与导出 `rebuildIndex()`（DEC-4）、模糊匹配、输入联想（top 6、防抖 150ms）、空态三件套（3 个相近推荐 + Clear + 求词条邮箱链接）、与 ITEM-3 静态壳的集成。
  - 依赖：ITEM-1（索引取自内容目录）、ITEM-3（搜索框静态壳与集成点）。
  - 验收要点：`eutroph` 命中 `sample-eutrophication`；大小写不敏感；排序为完全匹配 > 前缀 > 模糊 > updatedAt 降序，**updatedAt 相同时以 slug 升序为第二关键字**；`rebuildIndex()` 可在保存后被调用且结果立即可查；索引构建失败时页面不白屏而是显示空态。
  - 设计约束：索引字段名与 DEC-2 一致；按 DEC-4 的时机重建。

- **ITEM-8 · filter-molecule-concept**（`cs-feat`）
  - 可交付：Molecules 按 Type→`subtype`→Unit→Function 级联筛、Concepts 按 Unit→Category 筛、筛选状态写入地址、非法参数忽略并回退空态、与 ITEM-3 静态壳的集成。
  - 依赖：ITEM-2（筛选项全部读分类表）、ITEM-3（列表静态壳）、ITEM-1（列表数据来源与样例）。
  - 验收要点：选 Type=lipid 后 Further 只剩 phospholipid/steroid；选 Type=carb 或 protein（subtypes 为空）时 **Further 筛选器不显示**且不报错；结果计数正确；复制地址在另一标签页打开结果一致；刷新不丢筛选；非法 `?type=xxx` 被忽略且回退空态。
  - 设计约束：按 DEC-3、DEC-8。

- **ITEM-9 · deploy-vps**（`cs-feat`）
  - 可交付：站点部署到 VPS 并可公网访问（Caddy + systemd）、HTTPS 生效、`data/.env` 就位、`scripts/update.sh` 一条命令更新、交接文档（目录拓扑 / 更新 / 日志 / 账号增改 / `data/` 备份）。
  - 依赖：ITEM-3、ITEM-6、ITEM-7、ITEM-8（DEC-10）。
  - **前置准入**：VPS 与域名已就绪、git 远端可写。**未就绪时本子项阻塞并记入 `blocked_by`，不宣称上线**。
  - 验收要点（仅部署口径，功能验收归整体验收）：
    1. 公网可访问且 HTTP 跳 HTTPS；进程崩溃后 systemd 自动重启；`journalctl -u biobox` 能看到启动日志；交接文档齐备。
    2. `update.sh` 一条命令完成更新，且**纯内容改动无需执行它**；脚本在 Node 大版本不是 26 时退出非 0 并打印原因。
    3. **敏感面不可访问（封闭断言）**：枚举禁止集——`data/` 下每个实际文件（部署时 `ls` 枚举，不写死文件名）、`.env`、一切以 `.` 开头的路径；
       每类至少构造一条普通请求与一条变体（URL 编码如 `/%64ata/users.json`、路径遍历如 `/data/../data/users.json`、
       尾斜杠如 `/data/users.json/`），断言**状态码 ∈ {404, 403}**。
       同时断言 `/content/case/sample-eutrophication.md` 与 `/content/taxonomy.json` 直接请求同样不可取原文。
       附加兜底断言：**任何命中禁止集的响应，其响应体都不得包含 `users.json` 的内容或 `SESSION_SECRET` 的值**
       （正常情况下 4xx 无正文、该断言恒真；它的作用是将来路由或静态服务变更导致返回 200 时仍能被抓住）。
  - 设计约束：按 DEC-9、DEC-12、DEC-13。

## 最终交付索引

待执行后回填（本 Epic 完成时逐项列出子项、交付物指针与证据）。

## 整体验收

全部子项完成后，对 owner 已批准的验收标准做一次独立验收：

- 公网可访问：全部路由可打开；无内容页显示"说明 + 例子"
- 编辑闭环：组员登录后台改一条 `sample-*` 词条 → 仓库多一个符合模板的提交 → 前台刷新即变 → 出现在 All 与搜索结果中
- 五类内容：molecule / concept / case / resource / help 各有一条 `sample-*` 可被合法写入并正确渲染；非法输入被明确拦截
- 搜索：`eutroph` 命中 `sample-eutrophication`；联想与空态符合预期
- 筛选：两套级联筛选可用，地址可分享且刷新保持；`carb`/`protein` 下不显示 Further 筛选器
- 跳转：`redirects.json` 命中项返回 301
- 部署：HTTPS 生效、进程自愈、一条命令可更新、`data/` 不可经 HTTP 访问且不入库
- 敏感面：按 ITEM-9 的封闭断言全部通过（禁止集逐条请求均非 2xx、响应体不含密钥或账号内容）
- 运行时一致：本机与 VPS 的 Node 大版本相同（`node -v` 比对），且 `npm ci` 可复现安装
- **范围守护（机器判定，仅 Epic 验收期有效）**：`content/{molecule,concept,case,resource,help}/` 下除 `sample-*.md` 外无其他 `.md` 文件；样例总数 ≤10；`scripts/check-samples.js` 退出码 0。验收通过后该脚本按 DEC-11 删除。

## 遗留风险

- **内容生产无计划**：本 Epic 只保证"能写"，不产出教学内容。U1 量级约 38 条、全库量级 400-600 条，是项目真正的瓶颈，需要另起 Epic 或运营计划。
- **单点依赖**：只有 owner 能碰代码，毕业或停更即冻结。交接文档是本 Epic 交付物，但继任者本身没有着落。
- **机器与域名是外部依赖**：ITEM-9 依赖其就绪，未就绪时 Epic 停在该子项。
- **新手运维能力**：Caddy、systemd、证书、日志排查对 owner 是新领域，首次部署的失败模式可能超出预期。
- **`data/` 不在 git 备份内**：账号与会话丢失只能重建（后果是重新加账号，不丢内容）。
- **同词条并发覆盖**：两人同时改同一条按后提交覆盖，不合并，丢失只能靠 git 找回；高频协作时需重新评估。
- **分类表值域偏窄且有空子类**：v1 冻结值取自设计图原词（subtypes 仅 phospholipid/steroid），carb/protein 无细分，Further 筛选对这两类不显示；真实内容写作时大概率需要追加，每次追加都要跑一遍构建校验。
- **改值场景依赖手工**：placeholder 换真实单元、分类表改名以外的调整，都走手工批量改文件 + 一次提交，没有界面保护，容易改漏。
- **标签与单元治理归属未定**：加标签、加单元目前只有 owner 改分类表，内容量上来后 owner 会成为唯一瓶颈。
- **产品成功指标未定**：本 Epic 验收只覆盖工程口径，"学生是否真的用起来"尚无度量。
- **工具链是三个新版本叠加**：签约时点 Node 26 尚未进入 LTS（按 Node 惯例偶数版会在当年 10 月转 LTS，
  签约日为 2026-09-18），Astro 7 与 vitest 5 均为当年发布的大版本。适配器与周边插件滞后是真实风险；
  若撞上不兼容，回退不是改一个数字——**Astro 与 vitest 必须联动退版，并改本 Epic**。
- **样例退役靠人工触发**：`sample-` 前缀是硬判据，但"首次录入同名真实词条时删除样例"是人工动作，漏做会导致样例与真实内容并存。
