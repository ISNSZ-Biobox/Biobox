---
doc_type: issue-report
issue: 2026-09-19-dev-server-exposes-project-files
status: confirmed
severity: P1
summary: npm run dev 的开发服务器把项目根目录当静态资源提供，/data/users.json 等敏感文件可被直接读取
tags: [security, dev-server, exposure]
---

# 开发服务器暴露项目根目录 Issue Report

## 1. 问题现象

`npm run dev` 起开发服务器后，直接请求 `/data/users.json`，**返回 200 与完整账号文件原文**，
其中包括 `passwordHash`（bcrypt 哈希）。

同类路径在 dev 下同样可读：`/data/sessions.json`、`/content/taxonomy.json`、`/content/redirects.json`、
`/content/{kind}/{slug}.md`（内容源文件原文）、`/package.json`。

对照：**生产形态**（`npm run build` 后 `node dist/server/entry.mjs`）对同一批路径**全部返回 404**。

## 2. 复现步骤

1. `npm run dev`
2. 浏览器打开 `http://localhost:4321/data/users.json`（或用 `curl http://localhost:4321/data/users.json`）
3. 观察到：HTTP 200，页面/响应体是一段 JSON 数组，形如
   `[{"username":"david","displayName":"David","passwordHash":"$2b$10$...","createdAt":"2026-09-18"}]`
4. 换成 `http://localhost:4321/content/taxonomy.json` → 同样 200，返回分类表原文

**对照实验（证明不是环境差异）**：`npm run build && PORT=4399 node ./dist/server/entry.mjs`，
再请求同一批路径 → **全部 404**。

**复现频率：稳定 100%**（干净重启的 dev 服务器上连续复现）

## 3. 期望 vs 实际

**期望行为**：`data/` 下的文件**不得经 HTTP 访问**（DEC-9 明确要求 `data/` 不被任何路由或静态目录服务；
ITEM-9 的验收要点里有对应的封闭断言）。开发服务器即使不做完整防护，也不应把口令哈希暴露出去。

**实际行为**：dev 下 `/data/users.json` 等敏感路径返回 **200** 且内容原样可读。

## 4. 环境信息

- 涉及模块 / 功能：本地开发服务器（`astro dev`）的静态文件服务
- 相关文件 / 函数：**待定**（阶段 2 分析）
  - 已知相关配置入口：`astro.config.mjs`
- 运行环境：**仅 dev**；生产构建不受影响
- 其他上下文：Node `v26.0.0`、Astro `7.3.3`；dev 服务器**绑定到局域网**（启动日志显示
  `Network: http://192.168.2.146:4321`），同网段其他机器同样可访问

## 5. 严重程度

**P1 严重** — 泄漏的是口令哈希与全部内容源文件；有绕过方法（不要在有不可信网段的机器上跑 dev，或用生产构建），
且部署产物本身是安全的，所以不阻塞上线。但 DEC-9 的要求在开发期被违反，暴露面真实存在。

## 备注

以下为验收时的**原始观测对照表**，**未做归因**（归因与修复方案留给阶段 2）：

| 路径 | dev (:4321) | 生产 (:4399) |
|---|---|---|
| `/data/users.json` | **200**（178B，含 `passwordHash`） | 404 |
| `/data/sessions.json` | **200**（757B） | 404 |
| `/content/taxonomy.json` | **200** | 404 |
| `/content/redirects.json` | **200** | 404 |
| `/content/case/sample-eutrophication.md` | **200** | 404 |
| `/package.json` | **200** | 404 |
| `/data/../data/users.json`（路径遍历） | **200** | 404 |
| `/../data/users.json` | **200** | 404 |
| `/content/../data/users.json` | **200** | 404 |
| `/%64ata/users.json`（URL 编码） | **200** | 404 |
| `/data/%75sers.json` | **200** | 404 |
| `/%2e%2e/data/users.json` | 404 | 404 |
| `/data/..%2fusers.json` | 404 | 404 |
| `/data/users.json/`（尾斜杠） | 404 | 404 |
| `//data/users.json` | 404 | 404 |
| `/.env` | 404 | 404 |
| `/.git/config` | **403** | 404 |

补充观测：

- 本地**不存在** `.env` 文件，所以 `/.env` 的 404 不能作为防护生效的证据。
- 生产形态的响应体经检查不含 `passwordHash`（命中 0 次）。
