# Aguila

AI 时代的 CRM：对话为主、界面确认、对象可插拔。**当前仓库是 0.0.1 的全栈脚手架 + 邮箱验证码登录 + 组织 / 空间两层（切换器、组织设置、改名）+ 成员管理（按邮箱添加、角色、移除、多组织切换）+ 客户档案（公司 / 联系人两层，不可删除）+ 任务（可挂到任意记录，指派给人或助理，到期进视图）**——可安装、可迁移、可启动、可测试、可持续迭代；商机等其余业务对象尚未开始。

## 技术栈

| 层     | 选型                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------ |
| 运行时 | Node.js 22 LTS（`>=22.19.0`）· TypeScript 6（严格模式）                                          |
| 后端   | NestJS 12（Express 5，ESM）· REST + OpenAPI 3（`/api/docs`）                                     |
| 数据库 | PostgreSQL 16+ · Drizzle ORM · 纯 SQL 迁移（`drizzle-kit generate`）                             |
| 前端   | React 19 · React Router · Vite 8 · Tailwind CSS 4 · shadcn/ui（neutral 语义 token，浅 / 深主题） |
| 邮件   | nodemailer（SMTP）· 开发 / 测试用文件出站                                                        |
| 日志   | pino（生产 JSON，开发 pino-pretty）                                                              |
| 测试   | 服务端 Vitest + supertest（真库）· 前端 Vitest + Testing Library · 端到端 Playwright             |

## 目录

```
.
├─ apps/
│  ├─ server/            NestJS API：auth / org / customers / mailer / context / config / common / db / health / storage
│  │  ├─ drizzle/        纯 SQL 迁移 + meta 快照（进仓库）
│  │  └─ src/            main.ts → app.module.ts → app.setup.ts（HTTP 装配，e2e 与生产共用）
│  └─ web/               React 单页：features/auth（登录、会话）、features/organizations（组织设置、成员管理、切换空间、无组织 / 被拒整页）、features/customers（客户 / 联系人：列表、记录页、新建对话框）、features/settings（设置分区与账户）、features/health、components/layout（侧栏、空间切换器）
│     └─ e2e/            Playwright：登录 / 路由 / 冒烟 / 组织与空间 / 成员管理
├─ docs/adr/             架构决定记录（0001 对外 id 与主键分离）
├─ compose.yaml          本地 PostgreSQL 16
├─ .env.example          环境变量样例
└─ .github/workflows/ci.yml   推送 / PR 到 main：安装 → 迁移 → typecheck / lint / format / test / build
```

## 从零启动

前置：Node.js `>=22.19.0`（`node -v`）、Docker（用于本地数据库；也可自备 PostgreSQL 16 并改 `DATABASE_URL`）。

```bash
# 1. 安装依赖（首次必须用 npm ci 生成一致的 node_modules）
npm ci

# 2. 准备环境变量（至少填一个随机的 AUTH_SECRET：openssl rand -hex 32）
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

本地默认 `MAIL_TRANSPORT=file`：验证码邮件不会真的发出，而是写到 `<FILE_STORAGE_DIR>/mail-outbox/<时间戳>-<收件人>.eml`，打开最新一封拿 6 位验证码。

macOS 安装 Node 22（不改默认 node）：`brew install node@22` 后在当前终端 `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`。

## 脚本

| 脚本                                       | 作用                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `npm run dev:server` / `dev:web`           | 开发：Nest `--watch` / Vite 开发服务器（5173 被占用时自动顺延）                                |
| `npm run build`                            | 先构建前端到 `apps/web/dist`，再构建服务端到 `apps/server/dist`                                |
| `npm start`                                | 生产：`node apps/server/dist/src/main.js`                                                      |
| `npm run typecheck`                        | 两个 workspace 各自 `tsc --noEmit`                                                             |
| `npm run lint` / `format` / `format:check` | ESLint 10（flat config）/ Prettier                                                             |
| `npm test`                                 | 服务端（含真库 e2e）+ 前端单元测试                                                             |
| `npm run test:e2e`                         | Playwright：默认自起生产服务；已有服务时 `E2E_BASE_URL=http://127.0.0.1:3000 npm run test:e2e` |
| `npm run db:migrate`                       | 应用 `apps/server/drizzle` 下的 SQL 迁移                                                       |
| `npm run db:generate`                      | 由 `src/db/schema` 生成迁移 SQL（`-- --custom --name=xxx` 生成手写迁移）                       |
| `npm run check`                            | typecheck → lint → format:check → test → build（CI 跑的就是它拆开的步骤）                      |

服务端 e2e 需要一个可连的 PostgreSQL（`DATABASE_URL`，迁移已跑）；CI 在跑测试前已经起好库并迁移。

## 环境变量

复制 `.env.example` 为 `.env`（`.env` 不进仓库）。启动时用 Zod 校验，缺错即退出并只列出字段名与原因，不回显取值。

| 变量                                              | 必填        | 默认                    | 说明                                                                                              |
| ------------------------------------------------- | ----------- | ----------------------- | ------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                        | 否          | `development`           | `development` / `test` / `production`；开发态日志走 pino-pretty                                   |
| `PORT`                                            | 否          | `3000`                  | API 端口；生产形态同时托管前端                                                                    |
| `LOG_LEVEL`                                       | 否          | `info`                  | pino 级别                                                                                         |
| `DATABASE_URL`                                    | **是**      | —                       | `postgres://` 或 `postgresql://` 连接串；只从环境读取，不进代码 / 日志 / 错误信息                 |
| `FILE_STORAGE_DIR`                                | **是**      | —                       | 文件存储根目录；相对路径按进程启动目录解析为绝对路径，启动时自动创建                              |
| `AUTH_SECRET`                                     | **是**      | —                       | ≥ 32 字符；会话 token 与验证码的 HMAC 密钥                                                        |
| `MAIL_TRANSPORT`                                  | 否          | `smtp`                  | `smtp`（生产）/ `file`（开发 / 测试，邮件写到 `<FILE_STORAGE_DIR>/mail-outbox`；production 拒绝） |
| `SMTP_HOST` `MAIL_FROM`                           | smtp 时必填 | —                       | SMTP 服务器与发件人（`Aguila <no-reply@example.com>`）                                            |
| `SMTP_PORT` `SMTP_SECURE` `SMTP_USER` `SMTP_PASS` | 否          | `587` `false`           | `SMTP_SECURE=true` 为直接 TLS（常见 465）                                                         |
| `TRUST_PROXY`                                     | 否          | 不信任代理头            | 部署在反向代理之后才配（如 `loopback` / `1`）；决定 `req.ip` 是否取 `X-Forwarded-For`             |
| `API_PROXY_TARGET`                                | 否          | `http://127.0.0.1:3000` | 仅 Vite 开发服务器：`/api` 代理目标                                                               |

## API

- `GET /api/health` → `200 { status:"ok", version, timestamp, uptimeSeconds, checks:{ database:{ status:"ok", latencyMs } } }`；数据库不可达 → `503`，`status:"degraded"`，不含连接细节。
- 认证（`/api/auth/*`，详见 `/api/docs`）：
  - `POST /api/auth/codes { email }` → `200 { expiresInSeconds: 600, resendAfterSeconds: 60 }`。未注册与已注册邮箱的响应**字节级一致**。`429 RATE_LIMITED`「请稍后再试」（60 秒冷却 / 邮箱每小时 10 次 / IP 每小时 30 次，`details.retryAfterSeconds`）；`503 EMAIL_SEND_FAILED`「验证码发送失败，请稍后重试」（发信失败不触发冷却，可立刻重试）。
  - `POST /api/auth/verify { email, code }` → `200 { user, organization, space, tips, removedFromOrganizationName }` + 会话 Cookie。未注册邮箱自动建账号；邮箱被组织预添加时直接进添加它的组织（不建个人组织），全新且未被预添加才建个人组织 + 默认空间；落点是上次使用的空间。一个组织都不剩时 `organization` / `space` 为 `null`；上次所在组织已把本人移除时 `removedFromOrganizationName` 给组织名（只提示一次）。`400 OTP_INCORRECT`（`details.attemptsRemaining`）/ `OTP_LOCKED`（连错 5 次）/ `OTP_EXPIRED`。
  - `GET /api/auth/me` → 当前会话 `{ user, organization, space, tips:{ renameHintSeen } }`；`POST /api/auth/logout` → `204` 并吊销会话；`PUT /api/auth/me/tips/rename-hint` → `204`，把首次进入提示记为已看过（幂等）。
  - `PUT /api/auth/me/space { spaceId }` → `200` 切换当前会话所在空间（返回与 `/me` 同形状）。空间必须是本人是成员的组织下的：否则 `403 NOT_A_MEMBER`「你已不在「{组织名}」」（`details.organizationName`）；空间不存在 `404`。
- 组织与空间（`/api/organizations/*`、`/api/spaces/*`，id 一律对外 id）：
  - `GET /api/organizations` → `{ organizations:[{ id, name, role, spaces:[{ id, name, isDefault, isCurrent }] }] }`：我加入的全部组织，按加入时间升序（切换器分组菜单）。
  - `POST /api/organizations` → `201` 会话信息：仅无组织会话可用（被移除后一个组织都不剩），建个人组织 + 默认空间 + 管理员成员关系并绑定当前会话；已有组织 → `409 ALREADY_IN_ORGANIZATION`「你已在一个组织里」。
  - `GET /api/organizations/current` → `{ organization:{ id, name }, role, spaces:[{ id, name, isDefault, isCurrent }] }`。
  - `GET /api/organizations/current/people` → `{ people:[{ id, email }] }`：成员目录（AGI-4 Q3=A），本组织全部正式成员按邮箱升序，**任何有组织的会话都可读**；只给对外 id 与邮箱，不含角色、不含待加入——选负责人、显示负责人邮箱的数据来源。
  - 成员（仅组织管理员，`403 FORBIDDEN`「需要组织管理员」；行 id 是正式成员 `mem_` 或待加入记录 `pdm_`）：
    - `GET /api/organizations/current/members` → `{ members:[{ id, status:"pending"|"active", email, userId|null, role, createdAt, joinedAt|null }] }`，待加入在前（添加时间倒序），已加入按加入时间倒序。
    - `POST /api/organizations/current/members { email }` → `201 { member }`：未注册邮箱也允许（待加入，对方登录后转成正式成员）；邮箱去空白转小写；已在本组织（正式成员或待加入）→ `409 ALREADY_MEMBER`「这个邮箱已是组织成员」（只按本组织判断）；格式错 `400`。
    - `PATCH /api/organizations/current/members/:id { role }` → `200 { member }`：唯一管理员降为成员 → `409 LAST_ADMIN`「组织至少保留一个管理员」；待加入行改的是转正时的角色。
    - `DELETE /api/organizations/current/members/:id` → `204`：同一事务删掉对方在本组织的全部会话（别的组织不动，空间内数据保留）；删自己 → `409 CANNOT_REMOVE_SELF`「不能移除自己。」；行不在当前组织 `404`。
  - `PATCH /api/organizations/current { name }` / `PATCH /api/spaces/:spaceId { name }` → `200 { id, name }`。名称去首尾空白后 1–64 字符，允许重名；`400` 空名或超长、`403` 不是组织管理员、`404` 空间不在当前组织。
  - `POST /api/spaces { name }` → 恒 `409 SPACE_LIMIT_REACHED`「0.0.1 每个组织只能有一个空间」（接口只为给出口径一致的拒绝）。
- 客户档案（`/api/companies/*`、`/api/contacts/*`，AGI-4；id 一律对外 id：公司 `cmp_`、联系人 `ctc_`；不在本空间一律 `404 NOT_FOUND`「请求的资源不存在」，不区分「不存在」与「在别的空间」）：
  - `GET /api/companies?q=` → `{ companies:[{ id, name, domain, notes, owner:{ id, email, removed }|null, lastActivityAt, createdAt }] }`：本空间全部公司，不分页；`q` 去首尾空白后按名称不分大小写子串匹配（`%` `_` `\` 按字面），库内 `ORDER BY name, id`（前端再按拼音排）；`q` 不是字符串或超过 64 字符 → `400`。`owner.removed` = 负责人已被移出组织（读时判断）；`owner` 为 `null` 只在用户被删后出现。
  - `GET /api/companies/duplicates?name=&domain=` → `{ byName:[{ id, name, domain }], byDomain:[…] }`：同名 / 同域名**只提示不拦**——名称去首尾空白后完全相同（区分大小写），域名去首尾空白并转小写后完全相同；缺省或空白 → 对应空数组。
  - `POST /api/companies { name, domain?, ownerUserId?, notes? }` → `201 { company }`：名称去首尾空白后 1–64 字符（`400`「公司名称不能为空」/「公司名称最多 64 个字符」）；域名可空，非空则规范化（去首尾空白、去 `http(s)://` 与路径 / 查询 / 锚点、转小写）后必须是主机名格式（`400`「域名格式不正确，例如 example.com」），库里存规范化后的值；`ownerUserId` 缺省为当前用户，给了必须是本组织正式成员（`400 OWNER_NOT_MEMBER`「负责人必须是当前空间的成员」）；备注不 trim、≤ 2000 字符（`400`「备注最多 2000 个字符」）。同一事务写一条 `created` 事件。
  - `GET /api/companies/:id` → `200 { company }`；`PATCH /api/companies/:id { name?, domain?, ownerUserId?, notes? }` → `200 { company }`：规则同新建，至少带一项（`400`「至少提供一项要修改的字段」）；未提供的字段不动，提供的字段与现值相同（按规范化后的值比）不算变化——有变化才在同一事务里写 `updated` 事件（`changes:[{ field, from, to }]`）并刷新 `lastActivityAt`，无变化不写事件、时间不变。
  - `DELETE /api/companies/:id` → 恒 `405 CANNOT_DELETE`「客户是核心对象，不能删除。」（响应带 `Allow: GET, PATCH`；接口只为给出口径一致的拒绝，不查库，仓库里没有删除路径）。
  - `GET /api/contacts?q=&companyId=` → `{ contacts:[{ id, name, email, phone, jobTitle, company:{ id, name, domain }|null, createdAt }] }`：本空间全部联系人，不分页；`q` 匹配姓名 / 邮箱 / 所属公司名（不分大小写子串）；`companyId` 过滤，公司不在本空间 → `404`；库内 `ORDER BY name, id`。
  - `POST /api/contacts { name, email?, phone?, jobTitle?, companyId? }` → `201 { contact }`：姓名去首尾空白后 1–64 字符（`400`「联系人姓名不能为空」/「联系人姓名最多 64 个字符」）；邮箱可空，非空去空白转小写且必须合法（`400`「邮箱格式不正确」）；电话 ≤ 32（`400`「电话最多 32 个字符」）、职位 ≤ 64（`400`「职位最多 64 个字符」）；`companyId` 不在本空间 → `404`。同一事务写一条挂在所属公司上的 `created` 事件并刷新该公司的 `lastActivityAt`。
  - `GET /api/contacts/:id` → `200 { contact }`；`PATCH /api/contacts/:id { name?, email?, phone?, jobTitle?, companyId? }` → `200 { contact }`：规则同新建，至少带一项；`companyId: null` 表示改成无所属公司；事件挂在联系人**改后**所属的公司上，只刷新这家公司的 `lastActivityAt`。
  - `DELETE /api/contacts/:id` → 恒 `405 CANNOT_DELETE`「客户是核心对象，不能删除。」。
- 任务（`/api/tasks/*`，AGI-5；id 一律对外 id：任务 `tsk_`；不在本空间一律 `404 NOT_FOUND`；空间内全体成员可建、改、完成、改派、删除，不分角色）：
  - 对象形状：`{ id, title, status:"not_started"|"in_progress"|"done", due:{ date:"YYYY-MM-DD", time:"HH:mm"|null }|null, priority:"high"|"normal"|"low", assignee:{ kind:"member", user:{ id, email, removed } }|{ kind:"assistant" }|null, source:"user"|"assistant"|"workflow"|"import", links:[{ type:"company"|"contact", id, name }], notes, createdBy:{ id, email, removed }|null, createdAt, completedBy:{ user:{…}|null, source:"user"|"assistant"|"workflow" }|null, completedAt, updatedBy:{ id, email, removed }|null, updatedAt }`。`due` 存日期 + 可选时刻两列、不换算时区；逾期只看日期（带时刻的任务当天结束前不算逾期），时刻只用于同日内排序与显示。`assignee.removed` = 已移出组织（读时判断，可改派）。`links` 只含仍存在且同空间的记录（被删记录的关联读取时剔除）。
  - `GET /api/tasks?status=&assignee=&record=` → `{ tasks, counts:{ all, notStarted, inProgress, done }, facets:{ memberIds:[usr_], assistant, unassigned, removed } }`：本空间全部任务，不分页；`status` 按状态，`assignee` 是 `usr_` 或 `assistant` / `none` / `removed`，两者可叠加；`record` 只取直接关联该记录的任务（不在本空间 → 404）；`counts` 与 `facets` 只受 `record` 范围影响，不随状态 / 指派人筛选变化。固定排序：未完成在前（到期日升序、无到期日在后、同日按时刻），已完成在后按完成时间倒序。
  - `GET /api/tasks/next-due?companies=cmp_a,cmp_b&contacts=ctc_c` → `{ items:{ [id]:{ task:{ id, title, due, assignee } }|null } }`：每个请求的记录 id 都有键；取未完成、有到期日、最早的一条（逾期也算，同日按创建时间）。公司 = 直接关联该公司的任务 + 关联到该公司联系人的任务；联系人 = 直接关联；合计最多 100 个 id。
  - `POST /api/tasks { title, due?, priority?, assignee?, links?, notes? }` → `201 { task }`：标题去首尾空白 1–200 字符（400「请填写标题」/「标题最多 200 个字符」）；到期日必须是真实日历日（400「到期日格式不正确」），过去日期允许；`priority` 缺省 normal；`assignee` 缺省当前用户、`null` = 未指派、成员必须是本组织正式成员（400 `ASSIGNEE_NOT_MEMBER`「指派人必须是当前空间的成员」）；`links` 每条必须在本空间存在（否则 400 `LINKED_RECORD_NOT_FOUND`「关联的记录不存在」），重复去重；备注不 trim、≤ 2000；来源恒为 user（请求体不接受 `source`）。同一事务写任务与关联。
  - `GET /api/tasks/:id` → `{ task }`；`PATCH /api/tasks/:id { title?, status?, due?, priority?, assignee?, notes?, links?:{ add?, remove? } }` → `{ task }`：至少带一项；值没变的字段不算变化（无变化不刷新 `updatedAt`）；改到 `done` 写完成人 / 完成时间 / 完成来源，改到任何非完成态清空这三项；已完成任务仍可改其他字段。`due: null` 清空到期日。
  - `DELETE /api/tasks/:id` → `204`：同一事务删关联、删任务，并在每条仍存在的关联记录上写一条 `activities(action = task_deleted)` 事件、刷新相关公司的 `lastActivityAt`。
  - 服务层接缝（无 HTTP 路由，供 AGI-9 / AGI-19 / AGI-14 接入）：`TasksService.create(actor, input, { source:"assistant"|"workflow", approvedByUserId })` 写 `source` 并把 `createdBy` 记为批准人；`remove(…)` 的撤销即删除。
- 错误体统一为 `{ error:{ code, message, requestId, details } }`，`code` 取 `VALIDATION_ERROR | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | METHOD_NOT_ALLOWED | CONFLICT | RATE_LIMITED | SERVICE_UNAVAILABLE | INTERNAL_ERROR` 及各接口自定义码；`message` 为中文用户可读文案，不含堆栈与内部信息。
- 请求 ID：读取合法的 `X-Request-Id`，否则生成 UUID；回写同名响应头并进入日志。`authorization` / `cookie` 请求头与 `set-cookie` 响应头在日志中脱敏。
- OpenAPI：`/api/docs`（Swagger UI）与 `/api/docs-json`。

## 架构约定

- **分层**：controller → service → DbService（pg Pool + drizzle）。controller 不直接查库；边界用 Zod（环境变量、前端响应解析）与 class-validator（DTO，`ValidationPipe` 白名单模式）。
- **认证**：邮箱验证码一个入口完成注册与登录。验证码 6 位、10 分钟有效、60 秒冷却、连错 5 次作废；只存 `HMAC-SHA256(AUTH_SECRET, email:code)`，任何日志与响应不含明文。同邮箱的发码 / 验证在事务内持有 `pg_advisory_xact_lock`，并发请求不会各发一封。
- **会话**：`sessions` 表 + HttpOnly Cookie `aguila_session`（SameSite=Lax、生产 Secure、7 天）；库里只存 token 的 SHA-256；`AuthMiddleware` 解析会话写入 `req.auth` 与请求上下文，全局 `AuthGuard` 对非 `@Public()` 路由要求会话。会话可以没有组织（登录了但一个组织都不剩，`organization_id / space_id` 为空）：这种会话只能进标了 `@AllowWithoutOrganization()` 的路由（`/auth/me`、`/auth/logout`、`/auth/me/space`、`POST /organizations`），其余 `403 NO_ORGANIZATION`「你已不在任何组织」；`@CurrentUser()` 默认把上下文收窄成有组织的（`OrgAuthContext`）。任意接口 401 → 前端回登录页并提示登录状态已失效。
- **对外 id**（`docs/adr/0001-public-ids.md`）：实体表主键 `bigint identity` 只在库内使用；`public_id`（实体前缀 + 16 位 base62）是唯一出口。响应里的 `id` 一律是对外 id，入参里的实体 id 由 controller 校验格式、repository 解析成主键。新表、新接口不例外。
- **多租户**：请求上下文由会话派生 `{ userId, organizationId, spaceId }`（`@CurrentSpaceId()` 读空间主键）；0.0.1 每组织一个默认空间（`spaces` 部分唯一索引）。业务表（客户档案起）强制带 `space_id` 并在 repository 层统一过滤。`org` 模块的组织 / 空间 / 成员查询全部带 `organization_id`，空间按 `public_id + organization_id` 解析；改名与成员管理要求 `organization_members.role = admin`（`@CurrentUser()` 取会话上下文）。登录落点记在 `users.last_space_id`；待加入记录在 `organization_pending_members`，登录时按邮箱转成 `organization_members`。
- **客户档案**（AGI-4）：公司（`companies`）与联系人（`contacts`）两层，都是带 `space_id` 的业务表——repository 每个方法都按租户过滤，不在本空间的 id 一律 404。负责人存用户主键：写入时必须是本组织的正式成员（否则 `OWNER_NOT_MEMBER`），被移出组织后公司保留、`owner.removed` 读时按 `organization_members` 判断。每次写入在同一事务里往 `activities` 记一条事件（动作、`changes`、来源、操作人、时间），并把相关公司的 `last_activity_at` 推到同一时间，所以「最近活动时间」始终等于该公司最新一条事件；无变化的 PATCH 不写事件。公司与联系人不可删除：`DELETE` 在接口层恒回 405，仓库里没有删除路径。
- **迁移**：纯 SQL、forward-only，文件进仓库；每个文件头部注释写明回滚 SQL。
- **任务**（AGI-5）：`tasks`（任务：租户 `space_id`、对外 id `tsk_`、标题、状态、`due_date + due_time` 两列、优先级、指派类型 + 成员列、备注、来源、创建 / 完成 / 最后修改人及时间）与 `task_record_links`（任务 ↔ 记录多态关联：`record_type + record_id`，不建外键；记录存在性由 service 校验、读取时联表剔除）。附属记录的改动不写 `activities`；删除任务时对每条仍存在的关联记录写一条 `task_deleted`（`changes` 记任务对外 id 与标题）并刷新公司 `last_activity_at`（`greatest` 只往前推，同 AGI-4）。模板对象（AGI-11）接入时在 `tasks` 的可关联类型登记表加类型，不改表。迁移 `0005_tasks.sql`。
- **文件存储**：只从 `FILE_STORAGE_DIR` 取根目录；上传 / 下载 / 路径归一化与防穿越 / workspace 鉴权 / 50MB 上传随 AGI-12 落地；文件二进制不入库。开发用邮件出站也在这棵目录下（`mail-outbox/`）。
- **日志**：`LoggerModule`（nestjs-pino）；健康检查不记访问日志；pino-http 默认不记录请求体。
- **前端**：语义 token 只在 `apps/web/src/index.css` 定义（`--ring` 取更深 neutral 以保证焦点环 ≥3:1；`muted-foreground` 只放在 background / card / popover 上）；组件只用 `bg-background` 一类语义类，不出现 hex。按钮 / 输入框 / 导航 / 图标按钮高 44px（菜单项与行内小按钮 36px，AGI-2 定稿）；验证码每格 48×52px；侧栏用 shadcn Sidebar（240px；桌面固定不折叠，<768px 收为抽屉），顶部空间切换器是 DropdownMenu；浏览器标题空间页「{空间名} · Aguila」、设置页「设置 · {空间名} · Aguila」；状态区 `aria-live`；错误用 `role="alert"`；Toast 右下、宽 400、可关闭、不自动消失。接口调用统一走 `lib/api.ts`（Zod 校验 + 统一错误体）。主题切换记忆在 `localStorage("aguila-theme")`，首次跟随系统。
- **测试**：HTTP 契约测试用 `configureApp` 装配（与生产同一路径）；`auth.e2e-spec` / `org.e2e-spec` / `customers.e2e-spec` / `tasks.e2e-spec` 跑真实 PostgreSQL 与文件出站；Playwright 跑生产形态。

## 当前不包含

商机 / 合同 / 回款与模板对象、到期视图三栏（AGI-6）、活动时间线界面（AGI-7）、对话助理与审批、让助理处理与对话侧栏（AGI-8）、确认卡（AGI-9）、工作流与 workflow 编辑器（AGI-19）、角色模板与助理角色（AGI-20）、指标界面（AGI-22）、pg-boss 队列、SSE、文件上传下载、多语言、新建 / 删除空间、删除组织、姓名 / 显示名、邀请邮件与邀请链接。这些按 `.xwing-task` 需求批次逐条落地；队列与 LLM harness（pi SDK）将在对应需求引入，基线已定（pg-boss、方案 B）。

## 常见问题

- `npm ci` 报 engine 不匹配：Node 必须 `>=22.19.0`（Vitest 5 / Nest 12 / 后续 pg-boss、pi SDK 都要求 22）。
- `docker compose up` 端口 5432 被占：改 `compose.yaml` 的 `ports` 与 `.env` 的 `DATABASE_URL`。
- 端口 5173 被占：Vite 自动顺延到 5174，终端会打印实际地址。
- 浏览器打不开 `127.0.0.1:5173`：Vite 默认监听 `localhost`（部分机器解析为 IPv6 `::1`），请用终端打印的地址（`http://localhost:5173`）。
- 页面显示「服务状态异常 / 数据库不可用」：`docker compose ps` 看 db 是否 healthy，`npm run db:migrate` 是否执行过。
- 登录收不到验证码：本地默认 `MAIL_TRANSPORT=file`，到 `<FILE_STORAGE_DIR>/mail-outbox/` 打开最新一封 `.eml`；提示「请稍后再试」是 60 秒冷却或限流（邮箱每小时 10 次、IP 每小时 30 次），等一会再发。
- 生产形态登录后又立刻回到登录页：会话 Cookie 在 production 带 `Secure`，必须通过 HTTPS 访问；另确认反向代理把 `Cookie` 头原样透传。
- 启动报「环境变量校验失败：AUTH_SECRET」：`.env` 里 `AUTH_SECRET` 至少 32 个字符；`MAIL_TRANSPORT=smtp` 还要 `SMTP_HOST` 与 `MAIL_FROM`。
