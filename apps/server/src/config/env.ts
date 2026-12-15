import { resolve } from "node:path";
import { z } from "zod";

const isPostgresUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "postgres:" || url.protocol === "postgresql:") && url.hostname.length > 0
    );
  } catch {
    return false;
  }
};
/** .env.example 里的占位密钥；开发够用，生产必须换掉。 */
const EXAMPLE_AUTH_SECRET = "change-me-to-a-random-value-of-at-least-32-chars";

/** 环境变量里的布尔值：只认 true / 1（z.coerce.boolean() 会把 "false" 当成 true）。 */
const boolish = z.preprocess((value) => value === "true" || value === "1", z.boolean());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    DATABASE_URL: z
      .string()
      .min(1)
      .refine(isPostgresUrl, "必须是 postgres:// 或 postgresql:// 连接串"),
    FILE_STORAGE_DIR: z.string().min(1),
    AUTH_SECRET: z.string().min(32, "至少 32 个字符"),
    MAIL_TRANSPORT: z.enum(["smtp", "file"]).default("smtp"),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: boolish.default(false),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    MAIL_FROM: z.string().min(1).optional(),
    TRUST_PROXY: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && env.AUTH_SECRET === EXAMPLE_AUTH_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_SECRET"],
        message: "production 不能使用 .env.example 里的占位值，请换成随机密钥",
      });
    }
    if (env.MAIL_TRANSPORT === "smtp") {
      for (const key of ["SMTP_HOST", "MAIL_FROM"] as const) {
        if (!env[key]) {
          ctx.addIssue({ code: "custom", path: [key], message: "MAIL_TRANSPORT=smtp 时必填" });
        }
      }
    }
    if (env.MAIL_TRANSPORT === "file" && env.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["MAIL_TRANSPORT"],
        message: "production 不允许 file 出站（只用于开发 / 测试）",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** 校验原始环境变量；失败时只返回字段名与原因，不回显取值（避免泄露连接串与密钥）。 */
export function parseEnv(source: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const summary = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("；");
    throw new Error(`环境变量校验失败：${summary}`);
  }
  return parsed.data;
}

/** 仓库根目录：dist/src/config 与 src/config 距离根目录同为五级。 */
export const repoRoot = resolve(import.meta.dirname, "../../../../..");
