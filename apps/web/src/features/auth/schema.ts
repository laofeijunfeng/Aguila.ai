import { z } from "zod";
import { publicId } from "@/lib/public-id";

const organizationSchema = z.object({ id: publicId("org"), name: z.string() });
const spaceSchema = z.object({ id: publicId("spc"), name: z.string() });

/** GET /api/auth/me：organization / space 为 null 表示「登录了但一个组织都不剩」。 */
export const sessionInfoSchema = z.object({
  user: z.object({ id: publicId("usr"), email: z.string() }),
  organization: organizationSchema.nullable(),
  space: spaceSchema.nullable(),
  tips: z.object({ renameHintSeen: z.boolean() }),
});
export type SessionInfo = z.infer<typeof sessionInfoSchema>;

/**
 * POST /api/auth/verify：在 SessionInfo 上多一个被移除提示——
 * 上次所在的组织已不在成员列表时给组织名，登录页据此 Toast 一次。
 */
export const verifyResultSchema = sessionInfoSchema.extend({
  removedFromOrganizationName: z.string().nullable(),
});
export type VerifyResult = z.infer<typeof verifyResultSchema>;

export const sendCodeResponseSchema = z.object({
  expiresInSeconds: z.number(),
  resendAfterSeconds: z.number(),
});
export type SendCodeResponse = z.infer<typeof sendCodeResponseSchema>;
