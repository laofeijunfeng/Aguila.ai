import { z } from "zod";
import { publicId } from "@/lib/public-id";

export const sessionInfoSchema = z.object({
  user: z.object({ id: publicId("usr"), email: z.string() }),
  organization: z.object({ id: publicId("org"), name: z.string() }),
  space: z.object({ id: publicId("spc"), name: z.string() }),
  tips: z.object({ renameHintSeen: z.boolean() }),
});
export type SessionInfo = z.infer<typeof sessionInfoSchema>;

export const sendCodeResponseSchema = z.object({
  expiresInSeconds: z.number(),
  resendAfterSeconds: z.number(),
});
export type SendCodeResponse = z.infer<typeof sendCodeResponseSchema>;
