# 0001. 对外 id 与库内主键分离

- 状态：已采纳（Eddie，2026-12-15）
- 落地：AGI-1「邮箱加验证码一个入口完成注册与登录」

## 背景

前后端交互里的实体 id 有两个互相冲突的需求：

1. **连接与索引要快**：库内主键越紧凑越好，自增整数是最优解。
2. **不能把库内主键给前端**：连续整数暴露业务规模（第 137 个客户），可被枚举遍历，也让「换主键」变成不可能。

## 决定

所有涉及前后端交互的数据，只要涉及 id，一律走对外 id：

- 实体表主键 `id bigint GENERATED ALWAYS AS IDENTITY`，只在库内与 service 层使用。
- 每张实体表另有 `public_id text unique not null`：实体前缀 + `_` + 16 位 base62（`usr_7fK3qQ9mZx2PwR5t`；前缀：用户 `usr`、组织 `org`、空间 `spc`、成员 `mem`、待加入记录 `pdm`、公司 `cmp`、联系人 `ctc`、任务 `tsk`），由应用层用 `crypto.randomInt` 逐位生成，碰撞由唯一索引兜底。前缀让 id 自带类型，把用户 id 传到空间参数里一眼可辨。
- 接口响应、SSE、导出文件、URL 里的 `id` 一律是对外 id；主键不出现在任何响应、日志、URL。
- 入参（路径、查询、请求体）里的实体 id 一律是对外 id：controller 校验格式（`publicIdPattern(kind)`；同一路径接受几种实体时用 `publicIdPatternAny(...kinds)`，service 按前缀分流）→ repository 解析成主键 → service 只传主键。
- 类型上用 `PublicId<"usr">`（模板字面量）与 `Pk`（branded number）两个类型，编译期就不能混用。
- 不被前端引用的记录（会话 token、验证码、内部日志）不需要对外 id。

生成与校验的实现：`apps/server/src/db/public-id.ts`。

## 备选

- **主键 uuid + 对外 uuid**：两列各 16 字节，对外 id 不带类型，36 字符。
- **对外 uuid v7**：时间有序、索引友好，但同样不带类型。
- **不分离，直接把自增主键给前端**：最省事，但暴露规模、可枚举，且一旦发布就无法收回。

## 后果

- 每张实体表多一列 + 一个唯一索引；每次读取实体时多带一个字段。
- 新表、新接口不例外：加表时照 `db/schema/index.ts` 的 `pk()` / `publicId` 写法；加入参时用 `isPublicIdOf` / `publicIdPattern` 校验。
- 对外 id 不是秘密：它出现在 URL 与日志里是预期行为；真正的权限判断永远基于会话，不基于「猜不到 id」。
