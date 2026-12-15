import { z } from "zod";

/** 对外 id：实体前缀 + 16 位 base62（docs/adr/0001-public-ids.md）。 */
const publicId = (prefix: "usr" | "org" | "spc") =>
  z.string().regex(new RegExp(`^${prefix}_[0-9A-Za-z]{16}$`));

export const sessionInfoSchema = z.object({
  user: z.object({ id: publicId("usr"), email: z.string() }),
  organization: z.object({ id: publicId("org"), name: z.string() }),
  space: z.object({ id: publicId("spc"), name: z.string() }),
});
export type SessionInfo = z.infer<typeof sessionInfoSchema>;

export const sendCodeResponseSchema = z.object({
  expiresInSeconds: z.number(),
  resendAfterSeconds: z.number(),
});
export type SendCodeResponse = z.infer<typeof sendCodeResponseSchema>;
