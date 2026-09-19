---
doc_type: issue-fix-note
issue: 2026-09-19-dev-server-exposes-project-files
status: fixed
severity: P1
tags: [security, dev-server, vite, config]
---

# 开发服务器暴露项目根目录：修复记录

## 修复

**两个改动点，都在 `astro.config.mjs`：**

### 1. 主根因 —— 新增 `vite.server.fs.deny`（封闭敏感路径）

```js
import { resolve } from 'node:path';
const root = process.cwd();
// ...
vite: {
  plugins: [tailwindcss()],
  server: {
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem}', '**/.git/**',   // Vite 默认四条，必须保留（设置 deny 会覆盖默认值）
        '**/data/**',
        '**/content/**',
        '**/scripts/**',
        '**/tests/**',
        '**/.codestable/**',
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

两处写法是**实测撞出来的**，不是风格选择：

- 目录规则必须写 `**/data/**`：`fs.deny` 匹配的是文件的**绝对路径**，`data/**` 完全不生效（第一版就是这么漏的）。
- 根文件必须用 `resolve(root, ...)` **绝对路径锚定**：裸写 `package.json` 会连带拒绝
  `node_modules/react/package.json` 与 `node_modules/@astrojs/react/package.json`，打断 Vite 的依赖解析，
  导致 React 孤岛水合失败。
- **不能 deny `src/**`**：dev server 必须能把 `/src/**` 交给浏览器加载模块，否则前端整体崩坏。

### 2. 次根因 —— 监听地址从 `host: true` 收紧为 `host: '127.0.0.1'`

```diff
-  server: { port: 4321, host: true },
+  server: { port: 4321, host: '127.0.0.1' },
```

启动日志由 `Network  http://192.168.2.146:4321` 变为**不再出现 Network 行**，局域网不可达。

**注意：这两项互相独立。** deny 负责"文件不可读"，host 负责"谁能连上"。
将来若要用手机联调 dev server，把 `host` 改回 `true` 是**安全的**——文件仍由 deny 挡着。

### 3. 新增回归测试 `tests/server/dev-exposure.test.ts`（10 个用例）

真起 `astro dev`（随机空闲端口）→ 用 `node:http` 直发**原始 path**（`fetch` 会就地规范化 `..`，测不出路径遍历）
→ 跑封闭集合断言 → 进程组回收 + 端口回收断言。

- `data/` 的待测文件由**磁盘枚举**（`readdirSync`），不写死文件名——新增 data 文件自动纳入。
- 覆盖：`data/` 每个实际文件、`content/` 全量、6 个根文件 + `.git/config` + `.env`、
  12 种编码/遍历/大小写/尾斜杠/查询串变体。
- 每条断言都检查**响应体不含** `passwordHash` / `SESSION_SECRET` / `$2b$`。
- 反面对照：`public/` 资源 2xx、7 条 SSR 路由 200、`/admin` 重定向、`/admin/login` 200、
  `/src/**` 与 `/@vite/client` 200（水合依赖的红线）、局域网地址不可达。
- `afterAll` 用 `process.kill(-pid)` 杀**进程组**（SIGTERM→SIGKILL），并断言端口已释放。

## 证据

### 封闭集合探针：修复前 vs 修复后（真项目）

| | PASS | 泄漏 |
|---|---|---|
| 修复前（基线，真项目 `npm run dev`） | 15 | **20** |
| 修复后（真项目 `npm run dev`） | **35** | **0** |
| 修复后（生产 `node dist/server/entry.mjs`） | **35** | **0** |

修复前泄漏的 20 处包括：`data/users.json` 与 `data/sessions.json`（响应体含 bcrypt `passwordHash`）、
`content/taxonomy.json` / `redirects.json` / 各类 `*.md`、`package.json`、`package-lock.json`、
`tsconfig.json`、`astro.config.mjs`、`.gitignore`，以及 `/%64ata/users.json`、`/data/%75sers.json`、
`/data/../data/users.json`、`/../data/users.json`、`/content/../data/users.json`、`/DATA/users.json`、
`/data/users.json?x=1` 等变体。

修复后这些全部变为 **403**（Vite 的 deny 响应），少数变体为 404；**无一返回 2xx**。

### 测试的负向对照（证明它真的能挡住回归）

把 `astro.config.mjs` 临时还原成修复前版本再跑同一套测试：

- **5 个用例变红**，首个失败信息为
  `AssertionError: /data/sessions.json 返回了 200，敏感路径必须非 2xx`
- 同时"合法能力"用例（public 资源、SSR 路由、孤岛依赖）**仍绿** —— 说明该测试能精确区分
  "堵住了" 与 "堵太狠把功能弄坏了"，不是一刀切的假绿。
- 随后配置已还原为修复版并复跑全绿。

### 合法能力未被破坏（真项目）

- **浏览器实测**（`agent-browser`，真项目 dev server）：
  - React 孤岛水合正常：输入 `eut` → `aria-expanded=true`、下拉项 `["Eutrophication"]`、**控制台无错误**
  - `/molecules?type=lipid`：Further 正常、结果 1 条
  - 后台登录闭环：`/admin/login` → 登录 → `/admin` 200；`/admin/new/molecule` 的 `kind` 值为 `molecule`
  - `public/` 资源在浏览器中可加载（`/images/sample-phospholipid.png` 正常渲染 800×450）
- **HTTP 探针**：`/images/sample-phospholipid.png`、`/fonts/inter.woff2` → 200；
  `/`、`/search`、`/molecules` → 200；`/admin` → 302。
- **服务端读盘协议不受影响**：`fs.deny` 只作用于 dev server 的 HTTP 静态服务，不碰 Node `fs`。
  实测 `/case-studies/sample-eutrophication` 仍渲染出 `Eutrophication`，
  `/admin/login` 仍读得到 `data/users.json`（且页面不含 `passwordHash`）。
- **生产构建**：`npm run build` 通过；生产形态探针 PASS=35 / LEAK=0；敏感路径 404。

### 静态检查与测试

- `npm test` → **268 passed / 16 files**（比修复前的 258 多出本文件 10 个用例）
- `npm run typecheck` → 通过
- `npm run build` → 通过
- `npm run check:samples` → 通过
- `git diff --check` → clean

## 开发服务器现在的安全边界

**拒绝（403/404）**：`data/**`、`content/**`、`scripts/**`、`tests/**`、`.codestable/**`、
根目录的 `package.json` / `package-lock.json` / `tsconfig*.json` / `astro.config.mjs` / `.gitignore`、
`.env` / `.env.*`、`**/.git/**`。

**仍然允许（dev server 的职责所在）**：`/src/**`（浏览器要加载的应用模块）、`/node_modules/**`
（依赖预构建产物）、`/@vite/**`、`/@id/**`、`/@fs/**`（Vite 内部通道）、`public/` 下的静态资源
（`/images/**`、`/fonts/**` 等）、以及全部 SSR 路由。

**监听地址**：仅 `127.0.0.1`，不再监听局域网。

## 已知限制

1. **deny 是黑名单**：将来新增敏感目录（例如 `secrets/`、`backups/`）需要**同步加进 deny 列表**，
   否则会重新暴露。白名单方案（`fs.deny` 换成 `fs.allow`）能由构造保证封闭，但需要穷举 dev server
   的合法路径，漏一项就是前端静默崩坏——本次已评估过，风险高于收益。
2. **敏感路径返回 403 而不是 404**：会向请求者泄漏"该路径存在"这一信息。
   若要改成 404，需要一个返回 404 的自定义中间件（方案 C），本次未做。
3. **回归测试在"已有 dev server 运行"时会跳过**：Astro 7 不允许同一项目起第二个 dev server，
   而 `--force` 会杀掉开发者正在用的进程——测试绝不会那么做。跳过时会打印醒目说明，
   并提示先 `astro dev stop`。**CI 环境无 dev server，会自动运行。**
4. **测试需要清掉 `VITEST*` 环境变量**：实测 `VITEST=true` 会让 spawn 出来的 dev server 启动成不可用状态
   （根路径 404）。测试已在 `spawnEnv()` 里过滤，但这属于环境耦合，值得知道。
5. **测试耗时**：约 4 秒（含起停 dev server 与端口回收断言）。
6. **局域网联调能力被移除**：若组员需要手机访问 dev server，把 `host` 改回 `true` 即可——
   **文件保护不依赖 host，仍然是安全的**（见上文"两项互相独立"）。

## 范围核对

- **改动文件**：`astro.config.mjs`（28 insertions / 2 deletions）、新增 `tests/server/dev-exposure.test.ts`。
- **未改动**：`content/`、`data/` 的位置与内容（未移动、未复制进 `public/`、未加进任何静态目录）；
  `publicDir` 配置；内容读取协议（`src/content-engine/`）；认证读取（`src/server/auth.ts`）；
  以及另外两个 issue（P0 / P3）的任何文件。
- **提交方式**：本 issue 的改动以**独立 scoped commit** 提交，**未 push**。
- **副作用说明**：验证过程中登录过一次后台，因此 `data/sessions.json`（gitignored 的运行时文件）
  新增了一条会话记录。`content/`、`public/images/`、`data/users.json` 均未改动。

## 诊断中踩到并已排除的两个陷阱（记录以免后人重踩）

1. **沙箱用软链 `node_modules` 会让 Vite 水合凭空崩坏**：一度被误判成"deny 配置把前端弄坏了"。
   换成真实 `node_modules` 副本后基线完全正常。**安全修复的验证沙箱必须用真实副本。**
2. **`VITEST=true` 会让 spawn 出来的 dev server 变成 404**：这是"测试里起服务器"失败的真因，
   与 deny 配置无关。
