---
doc_type: issue-analysis
issue: 2026-09-19-dev-server-exposes-project-files
status: draft
root_cause_type: config
related: [dev-server-exposes-project-files-report.md]
tags: [security, dev-server, vite, config]
---

# 开发服务器暴露项目根目录 根因分析

## 1. 问题定位

| 关键位置 | 说明 |
|---|---|
| `astro.config.mjs:10` | `server: { port: 4321, host: true }` —— **`host: true` 让 dev server 绑定所有网卡**，所以启动日志出现 `Network: http://192.168.2.146:4321`。局域网暴露是**显式配置**，不是副作用 |
| `astro.config.mjs:9` | `vite: { plugins: [tailwindcss()] }` —— **没有配置 `vite.server.fs.deny`**。这是文件可被读取的直接原因 |
| （缺） | `src/middleware.ts` 不存在；`astro.config.mjs` 里没有 `publicDir` 覆盖、没有自定义 Vite 中间件；`package.json` 无相关配置。**排除"根目录被当成 publicDir"这一假设**（`publicDir` 未设置，取 Astro 默认 `public/`） |

**机制**：`astro dev` 启动的是 Vite dev server，其静态服务中间件**会提供项目根目录下的任意文件**，
只受 `server.fs.deny` 拦截。Vite 的默认 deny 是：

```
['.env', '.env.*', '*.{crt,pem}', '**/.git/**']
```

因此 `.env` 与 `.git/**` 被挡（实测 `/.env` 404、`/.git/config` 403），而 `data/`、`content/`、
`package.json` 等项目文件**不在默认拒绝集内**，于是按普通静态文件被原样返回。

**为什么生产形态没这个问题**：生产走 `dist/server/entry.mjs`（Astro node adapter），
路由完全由 Astro 决定，不存在"把项目根当静态目录"这层中间件。这是两套不同的服务路径。

## 2. 失败路径还原

**正常路径（应当发生）**：浏览器请求 `/data/users.json` → 命中路由表 → 无匹配 → 返回 404。

**失败路径（实际发生）**：浏览器请求 `/data/users.json` → **Vite 静态服务中间件先于 Astro 路由接管**
（`data/users.json` 在 `server.fs.deny` 里没被拒）→ 直接读磁盘文件 → 200 + 原文。

**分叉点**：`astro.config.mjs` 的 `vite.server.fs.deny` 缺失 —— 由于该中间件在路由之前，权限判定
完全由这一份 deny 列表决定。

**lan 侧的分叉点**：`server.host: true` 使同一份暴露面对**整个局域网**可达（实测
`http://192.168.2.146:4500/` → 200）。两个分叉点相互独立：文件暴露是"能读到"，host 是"谁能读到"。

## 3. 根因

**根因类型**：`config`

**根因描述**：开发服务器沿用了 Vite 的默认文件访问策略——只要文件在项目根之内、又不在它那 4 条
默认拒绝规则里，就当作静态资源原样提供。这个项目把**敏感数据（`data/`）、内容源（`content/`）**和
**工程元数据（`package.json` 等）**都放在项目根下，于是默认策略恰好把最不该外泄的东西全部暴露。
`server.host: true` 又把这一暴露面从"本机"扩大到"整个局域网"。

**是否有多个根因**：**是，两个，相互独立。**

- **主根因（数据可读）**：未配置 `vite.server.fs.deny`（或等价的访问白名单）。
- **次根因（暴露范围）**：`server.host: true` 绑定全网卡。

两个都要处理：只堵文件 = 局域网内仍可访问 dev server 本身；只改 host = 本机仍能读到口令哈希，
且任何未来的多机/容器/端口转发场景会重新暴露（**你的验收标准 #10 已明确 host 不能作为唯一防护**）。

## 4. 影响面

**影响面实测（封闭集合探针，不是只看报告里的两个 URL）**

基线（当前配置）实测 **20 处泄漏 / 15 处正常**：

| 类别 | 泄漏情况 |
|---|---|
| `data/` 每个实际文件（`ls` 枚举） | `users.json`、`sessions.json` → **200，响应体含 `passwordHash`** |
| `content/` | `taxonomy.json`、`redirects.json`、`molecule/*.md`、`case/*.md` → **200** |
| 项目根文件 | `package.json`、`package-lock.json`、`tsconfig.json`、`astro.config.mjs`、`.gitignore` → **200** |
| 编码变体 | `/%64ata/users.json`、`/data/%75sers.json` → **200** |
| 路径遍历 | `/data/../data/users.json`、`/../data/users.json`、`/content/../data/users.json` → **200** |
| 大小写 | `/DATA/users.json` → **200**（macOS 文件系统大小写不敏感） |
| 查询串 | `/data/users.json?x=1` → **200** |
| 已被默认规则挡住 | `/.git/config` → 403；`/.env` → 404；`/%2564ata/...`、`/%2e%2e/...`、`/data/..%2fusers.json`、`/data/users.json/`、`//data/users.json` → 404 |

- **潜在受害模块**：任何把敏感文件放在项目根下的目录。本项目当前是 `data/`（口令哈希 + 会话令牌 hash）、
  `content/`（未发布的内容源）、`tests/`、`scripts/`、`.codestable/`（含 Epics 与工作游标）。
- **数据完整性风险**：**无**——这是只读暴露，不写入。
- **严重程度复核**：**维持 P1**。理由：部署产物（生产形态）已实测安全，所以不阻塞上线；
  但开发期暴露的是**可直接用于离线爆破的口令哈希**，且暴露面覆盖整个局域网。
  升级为 P0 不成立（不满足"影响生产/所有用户"），降级为 P2 也不成立（不是"少数用户"的边界情况）。

## 5. 修复方案

### 方案 A（推荐）· 用 `vite.server.fs.deny` 封闭敏感路径

- **做什么**：在 `astro.config.mjs` 的 `vite.server` 下增加 `fs.deny` 列表。**两个必须遵守的写法要点（已实测）**：
  1. **目录模式必须带 `**/` 前缀**：`data/**` **不生效**，`**/data/**` 才生效
     （`fs.deny` 匹配的是文件的**绝对路径**）。
  2. **根文件必须用绝对路径锚定**，不能用裸文件名：裸 `package.json` 会**连带拒绝
     `node_modules/react/package.json`**，打断 Vite 的依赖解析，导致 React 孤岛水合失败
     （实测报 `Failed to fetch dynamically imported module`）。正确写法是 `resolve(root, 'package.json')`。
  3. 设置 `fs.deny` 会**覆盖** Vite 默认值，所以必须把默认四条一并写回。
- **已实测通过的配置**（在隔离沙箱中验证，真仓库未改）：
  ```js
  import { resolve } from 'node:path';
  const root = process.cwd();
  // ...
  vite: {
    plugins: [tailwindcss()],
    server: {
      fs: {
        deny: [
          '.env', '.env.*', '*.{crt,pem}', '**/.git/**',        // Vite 默认，必须保留
          '**/data/**', '**/content/**', '**/scripts/**',
          '**/tests/**', '**/.codestable/**',
          resolve(root, 'package.json'),
          resolve(root, 'package-lock.json'),
          resolve(root, 'tsconfig.json'),
          resolve(root, 'tsconfig.node.json'),
          resolve(root, 'astro.config.mjs'),
          resolve(root, '.gitignore'),
        ],
      },
    },
  },
  ```
- **优点**：改动集中在配置文件；**封闭集合探针 PASS=35 / LEAK=0**；`public/` 资源、
  `/src/**` 模块、`/node_modules/.vite/deps/**`、`/@vite/client`、SSR 路由、后台登录全部实测正常；
  **浏览器水合实测正常（无控制台错误）**；生产构建与 258 个单测均不受影响。
- **缺点 / 风险**：deny 是**黑名单**——将来新增敏感目录（如 `secrets/`）需要记得同步加进来；
  且写法有三个已实测的陷阱（见上），后人改动容易踩。
- **影响面**：只动 `astro.config.mjs`。

### 方案 B · 改用 `vite.server.fs.allow` 白名单

- **做什么**：只允许 dev server 提供 `src/`、`public/`、`node_modules/`、`.astro/` 等白名单目录。
- **优点**：**封闭集合由构造保证**，新增目录默认不可读，比黑名单更安全。
- **缺点 / 风险**：需要穷举 dev server 真正需要提供的所有路径；`.astro/`、`/@fs/` 内部路径、
  Vite 依赖预构建缓存等一旦漏列，表现为**前端静默崩坏**（本次已在沙箱中亲历软链导致的同类现象，
  排查成本很高）。改动风险明显高于 A。
- **影响面**：只动 `astro.config.mjs`，但语义影响面覆盖整个 dev 服务。

### 方案 C · 自定义 Vite 插件做请求拦截

- **做什么**：写一个 `configureServer` 前置中间件，对封闭集合路径直接返回 404。
- **优点**：控制最细——可以返回 **404 而不是 403**（不泄漏"该路径存在"这一信息）；可复用同一份列表。
- **缺点 / 风险**：引入需要维护的代码；中间件顺序若排在 Vite 静态服务之后则**完全失效**（顺序敏感）。
- **影响面**：`astro.config.mjs` + 新增一个插件文件。

### 方案 D（建议与 A 组合）· 收紧监听地址

- **做什么**：把 `astro.config.mjs:10` 的 `host: true` 改为 `host: '127.0.0.1'`（或直接删除该字段，
  取 Vite 默认）。
- **优点**：消除局域网暴露面。**实测**：去掉 `host` 后日志变为 `Network: use --host to expose`，
  经局域网 IP 访问**连接失败**，本机 `localhost` 仍 200。
- **缺点 / 风险**：**会失去用手机/另一台机器访问 dev server 的能力**（若当前工作流依赖它，需保留 `host: true` 并依赖 A）。
- **影响面**：只动 `astro.config.mjs` 一行。

### 推荐方案

**推荐 A + D**。理由：

1. **A 修主根因**，且是**唯一经过完整验证**的方案——封闭集合探针全绿、浏览器水合正常、
   生产与单测不受影响；写法陷阱已摸清并在上面写明。
2. **不选 B**：白名单更"正确"，但需要穷举 dev server 的全部合法路径，漏一项就是前端静默崩坏——
   收益（防御未来新增目录）不足以抵消本次交付的确定性风险。值得作为独立任务另评估。
3. **不选 C**：为了 403 vs 404 的差别引入需维护的代码与顺序敏感性，不划算。
4. **D 作为纵深防御**：你的验收标准 #10 明确"host 不能作为唯一防护"——反过来也成立，
   文件不可读之后收紧监听仍是有效的第二层。**但它会牺牲局域网访问**，若你需要用手机联调，
   可以只做 A。**这一条请你定。**

## 6. 最小修复方案（明确边界）

- **改**：`astro.config.mjs` 一处（新增 `fs.deny`；若采纳 D 则再改一行 `host`）。
- **不改**：`content/` 与 `data/` 的**位置**（不移动到 `public/` 之外、不挪进 `public/`）；
  内容读取协议（`src/content-engine/`）与认证读取（`src/server/auth.ts`）——它们走 Node `fs`，
  与 `fs.deny` 无关（**已实测**：加 deny 后 `/`、`/search`、`/molecules` 与后台登录全部正常）。
- **不加**：不把 `content/` 复制进 `public/`，不把 `data/` 加进任何静态目录（你的验收标准 #9）。
- **不动**：`publicDir` 配置（本就正确，问题不在这里）。

## 7. 是否需要新增回归测试

**需要。** 这是安全属性，必须有机器可判的守护。三条路线：

| 路线 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| **1（推荐）** | **真起 dev server 的集成测试**：把 deny 列表抽成可导出常量（如 `src/server/dev-exposure.ts` 的 `DEV_FS_DENY`），测试用 `child_process` 起 `astro dev --port <随机>`，轮询就绪后对**封闭集合**逐个断言非 2xx，并断言 `public/` 资源 2xx、SSR 路由 2xx | **唯一能证明"文件不可读"这个安全属性的方式**；能挡住 Vite 语义变化（本次已亲历 `**/` 前缀与裸文件名的坑） | 需要起服务器，约 3-8 秒；需要处理端口占用与进程回收，CI 上需注意稳定性 |
| 2 | 仅断言配置：导入 `astro.config.mjs`，断言 deny 列表包含必需模式 | 极快、零外部依赖 | **只证明"列表里有这些字符串"**，不证明行为；写成裸文件名还会让测试变绿而线上仍泄漏 |
| 3 | 两者都做（配置断言 + 集成测试） | 覆盖最全 | 成本最高 |

**推荐路线 1**。若担心 CI 稳定性，至少要在 fix-note 里留下人工封闭集合验证的原始结果，
并把"起服务器验证"记录为后续补齐项。

## 8. 验证计划

按你的验收标准逐条落地（**必须分别验证 dev 与生产两种形态，且写入/读取类检查不能只跑 typecheck**）：

**dev 形态（`npm run dev`）**
1. **A 组 · `data/` 封闭集合**：`ls data/` **枚举实际文件**（不写死文件名）逐个请求，断言全部非 2xx；
   并断言响应体不含 `passwordHash` / `SESSION_SECRET` / `"username"`。
2. **B 组 · `content/`**：`taxonomy.json`、`redirects.json`、各类 `**/*.md` 断言非 2xx。
3. **C 组 · 项目文件**：`package.json`、`package-lock.json`、`tsconfig*.json`、`astro.config.mjs`、
   `.gitignore`、`.git/config`、`.env` 断言非 2xx。
4. **D 组 · 变体**：URL 编码（`/%64ata/...`、`/data/%75sers.json`）、路径遍历（`/data/../data/users.json`、
   `/../data/users.json`、`/content/../data/users.json`）、大小写（`/DATA/...`）、
   尾斜杠、双斜杠、查询串、双重编码——全部断言非 2xx。
5. **E 组 · 合法资源不受影响**：`/images/sample-phospholipid.png`、`/fonts/inter.woff2` → 2xx。
6. **F 组 · SSR 与后台**：`/`、`/search`、`/molecules`、词条详情页 → 2xx；`/admin` 未登录 → 302；
   **后台登录 → /admin 可用**；**`/search` 的 React 孤岛水合正常（联想可用、控制台无错误）**
   —— 这一条是本次实测发现的真实回归风险点，必须用浏览器验。
7. **G 组 · 红线**：`/src/**`、`/node_modules/.vite/deps/**`、`/@vite/client` 仍 2xx
   （dev server 必须能提供应用源码，否则前端整体崩坏）。

**生产形态（`npm run build` + `node dist/server/entry.mjs`）**
8. 重跑同一份封闭集合探针，断言仍然全绿（本次实测 PASS=35 / LEAK=0）。
9. `npm test`（258）、`npm run typecheck`、`npm run build`、`npm run check:samples` 全绿。

**host（若采纳 D）**
10. 断言启动日志出现 `use --host to expose` 且不再出现 `Network:`；经局域网 IP 访问应连接失败；
    本机 `localhost` 仍 200。

## 附：本次分析用到的输入

- 问题报告：`dev-server-exposes-project-files-report.md`（`status` 已按负责人指令对齐为 `confirmed`）
- `.codestable/attention.md`：已读，**仍为空模板**
- `.codestable/architecture/ARCHITECTURE.md`：已读，未涉及 dev server 静态服务策略
- `.codestable/compound/`：**空**，无相关 security / trick 沉淀可引用
- 验证环境：隔离沙箱 `$SCRATCHPAD/p1-sandbox/app`（**含真实 `node_modules` 副本**——用软链会让 Vite
  解析失败、水合假性崩坏，本次已因此误判过一次，特此记录）
