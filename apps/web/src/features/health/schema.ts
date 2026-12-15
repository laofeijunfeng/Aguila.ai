import { z } from "zod";

const databaseCheckSchema = z.object({
  status: z.enum(["ok", "error"]),
  latencyMs: z.number(),
});

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  version: z.string(),
  timestamp: z.string(),
  uptimeSeconds: z.number(),
  checks: z.object({ database: databaseCheckSchema }),
});

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    details: z.unknown().optional(),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
