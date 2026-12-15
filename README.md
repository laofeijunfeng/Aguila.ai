# Aguila

AI 时代的 CRM：对话为主、界面确认、对象可插拔。**当前仓库是 0.0.1 的全栈脚手架**——可安装、可迁移、可启动、可测试、可持续迭代，不含任何业务功能。

## 技术栈

| 层     | 选型                                                                              |
| ------ | --------------------------------------------------------------------------------- |
| 运行时 | Node.js 22 LTS（`>=22.19.0`）· TypeScript 6（严格模式）                           |
| 后端   | NestJS 12（Express 5，ESM）· REST + OpenAPI 3（`/api/docs`）                      |
| 数据库 | PostgreSQL 16+ · Drizzle ORM · 纯 SQL 迁移（`drizzle-kit generate`）              |
| 前端   | React 19 · Vite 8 · Tailwind CSS 4 · shadcn/ui（neutral 语义 token，浅 / 深主题） |
| 日志   | pino（生产 JSON，开发 pino-pretty）                                               |
| 测试   | 服务端 Vitest + supertest · 前端 Vitest + Testing Library · 端到端 Playwright     |

## 目录

```
.
├─ apps/
│  ├─ server/            NestJS API：config / common / db / health / storage / workspace
│  │  ├─ drizzle/        纯 SQL 迁移 + meta 快照（进仓库）
│  │  └─ src/            main.ts → app.module.ts → app.setup.ts（HTTP 装配，e2e 与生产共用）
│  └─ web/               React 单页：components/layout（侧栏 + 内容区）、features/health
│     └─ e2e/            Playwright 冒烟
├─ compose.yaml          本地 PostgreSQL 16
├─ .env.example          环境变量样例
└─ .github/workflows/ci.yml   推送 / PR 到 main：安装 → 迁移 → typecheck / lint / format / test / build
```

## 从零启动

前置：Node.js `>=22.19.0`（`node -v`）、Docker（用于本地数据库；也可自备 PostgreSQL 16 并改 `DATABASE_URL`）。

```bash
# 1. 安装依赖（首次必须用 npm ci 生成一致的 node_modules）
npm ci

# 2. 准备环境变量
cp .env.example .env

# 3. 起本地数据库（postgres:16-alpine）
docker compose up -d db

# 4. 迁移（可重复执行；按 journal 幂等）
npm run db:migrate

# 5a. 开发形态：两个终端
npm run dev:server   # Nest 监听 3000（--watch）
npm run dev:web      # Vite 5173，/api 代理到 3000 → 打开 http://localhost:5173

# 5b. 生产形态：构建后由 Node 3000 同时提供 /api 与前端静态资源
npm run build
npm start             # → http://localhost:3000
```

macOS 安装 Node 22（不改默认 node）：`brew install node@22` 后在当前终端 `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`。

## 脚本

| 脚本                                       | 作用                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `npm run dev:server` / `dev:web`           | 开发：Nest `--watch` / Vite 开发服务器（5173 被占用时自动顺延）                                     |
| `npm run build`                            | 先构建前端到 `apps/web/dist`，再构建服务端到 `apps/server/dist`                                     |
| `npm start`                                | 生产：`node apps/server/dist/src/main.js`                                                           |
| `npm run typecheck`                        | 两个 workspace 各自 `tsc --noEmit`                                                                  |
| `npm run lint` / `format` / `format:check` | ESLint 10（flat config）/ Prettier                                                                  |
| `npm test`                                 | 服务端 + 前端单元 / e2e（HTTP 契约）测试                                                            |
| `npm run test:e2e`                         | Playwright 冒烟：默认自起生产服务；已有服务时 `E2E_BASE_URL=http://127.0.0.1:3000 npm run test:e2e` |
| `npm run db:migrate`                       | 应用 `apps/server/drizzle` 下的 SQL 迁移                                                            |
| `npm run db:generate`                      | 由 `src/db/schema` 生成迁移 SQL（`-- --custom --name=xxx` 生成手写迁移）                            |
| `npm run check`                            | typecheck → lint → format:check → test → build（CI 跑的就是它拆开的步骤）                           |

## 环境变量

复制 `.env.example` 为 `.env`（`.env` 不进仓库）。启动时用 Zod 校验，缺错即退出并只列出字段名与原因，不回显取值。

| 变量               | 必填   | 默认                    | 说明                                                                              |
| ------------------ | ------ | ----------------------- | --------------------------------------------------------------------------------- |
| `NODE_ENV`         | 否     | `development`           | `development` / `test` / `production`；开发态日志走 pino-pretty                   |
| `PORT`             | 否     | `3000`                  | API 端口；生产形态同时托管前端                                                    |
| `LOG_LEVEL`        | 否     | `info`                  | pino 级别                                                                         |
| `DATABASE_URL`     | **是** | —                       | `postgres://` 或 `postgresql://` 连接串；只从环境读取，不进代码 / 日志 / 错误信息 |
| `FILE_STORAGE_DIR` | **是** | —                       | 文件存储根目录；相对路径按进程启动目录解析为绝对路径，启动时自动创建              |
| `API_PROXY_TARGET` | 否     | `http://127.0.0.1:3000` | 仅 Vite 开发服务器：`/api` 代理目标                                               |

## API

- `GET /api/health` → `200 { status:"ok", version, timestamp, uptimeSeconds, checks:{ database:{ status:"ok", latencyMs } } }`；数据库不可达 → `503`，`status:"degraded"`，不含连接细节。
- 错误体统一为 `{ error:{ code, message, requestId, details } }`，`code` 取 `VALIDATION_ERROR | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | METHOD_NOT_ALLOWED | CONFLICT | RATE_LIMITED | SERVICE_UNAVAILABLE | INTERNAL_ERROR`；`message` 为中文用户可读文案，不含堆栈与内部信息。
- 请求 ID：读取合法的 `X-Request-Id`，否则生成 UUID；回写同名响应头并进入日志。`authorization` / `cookie` 头在日志中脱敏。
- OpenAPI：`/api/docs`（Swagger UI）与 `/api/docs-json`。

## 架构约定

- **分层**：controller → service → DbService（pg Pool + drizzle）。controller 不直接查库；边界用 Zod（环境变量、前端响应解析）与 class-validator（DTO，`ValidationPipe` 白名单模式）。
- **多租户占位**：`WorkspaceMiddleware` 解析 `X-Workspace-Id`（只接受 UUID）写入 `req.workspaceId` 与 `RequestContextService`（AsyncLocalStorage），`@CurrentWorkspaceId()` 读取。**本期不鉴权、不隔离**；真正的归属随 R20–R22（登录、组织、空间、成员）落地，届时所有业务表强制 `workspace_id` 并在 repository 层统一过滤。
- **迁移**：纯 SQL、forward-only，文件进仓库；每个文件头部注释写明回滚 SQL。目前只有空基线 `0000_baseline`，不建业务表。
- **文件存储**：只从 `FILE_STORAGE_DIR` 取根目录；上传 / 下载 / 路径归一化与防穿越 / workspace 鉴权 / 50MB 上限随 R4 落地；文件二进制不入库。
- **日志**：`LoggerModule`（nestjs-pino）；健康检查不记访问日志。
- **前端**：语义 token 只在 `apps/web/src/index.css` 定义（`--ring` 取更深 neutral 以保证焦点环 ≥3:1；`muted-foreground` 只放在 background / card / popover 上）；组件只用 `bg-background` 一类语义类，不出现 hex。按钮 / 导航 / 图标按钮高 44px；状态区 `aria-live`；错误用 `role="alert"`；主题切换记忆在 `localStorage("aguila-theme")`，首次跟随系统。
- **测试**：HTTP 契约测试用 `configureApp` 装配（与生产同一路径），DbService 用 mock；Playwright 冒烟跑生产形态。

## 当前不包含

业务对象（客户 / 联系人 / 任务 / 商机 / 合同 / 回款）、视图、workflow、角色模板、对话助理与审批、pg-boss 队列、SSE、鉴权、文件上传下载、客户端路由、多语言。这些按 `.xwing-task` 需求批次逐条落地；队列与 LLM harness（pi SDK）将在对应需求引入，基线已定（pg-boss、方案 B）。

## 常见问题

- `npm ci` 报 engine 不匹配：Node 必须 `>=22.19.0`（Vitest 5 / Nest 12 / 后续 pg-boss、pi SDK 都要求 22）。
- `docker compose up` 端口 5432 被占：改 `compose.yaml` 的 `ports` 与 `.env` 的 `DATABASE_URL`。
- 端口 5173 被占：Vite 自动顺延到 5174，终端会打印实际地址。
- 浏览器打不开 `127.0.0.1:5173`：Vite 默认监听 `localhost`（部分机器解析为 IPv6 `::1`），请用终端打印的地址（`http://localhost:5173`）。
- 页面显示「服务状态异常 / 数据库不可用」：`docker compose ps` 看 db 是否 healthy，`npm run db:migrate` 是否执行过。
