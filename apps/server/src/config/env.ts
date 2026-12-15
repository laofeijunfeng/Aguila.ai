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

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  DATABASE_URL: z
    .string()
    .min(1)
    .refine(isPostgresUrl, "必须是 postgres:// 或 postgresql:// 连接串"),
  FILE_STORAGE_DIR: z.string().min(1),
});

export type Env = z.infer<typeof envSchema>;

/** 校验原始环境变量；失败时只返回字段名与原因，不回显取值（避免泄露连接串）。 */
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
