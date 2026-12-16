import { z } from "zod";

/** pdm = 待加入成员（按邮箱预添加、对方还没登录）；cmp = 公司；ctc = 联系人；tsk = 任务。 */
export type PublicIdPrefix = "usr" | "org" | "spc" | "mem" | "pdm" | "cmp" | "ctc" | "tsk";

/** 对外 id：实体前缀 + 16 位 base62（docs/adr/0001-public-ids.md）。前缀防止把用户 id 传到空间参数里。 */
export const publicId = (prefix: PublicIdPrefix) =>
  z.string().regex(new RegExp(`^${prefix}_[0-9A-Za-z]{16}$`));
