import { z } from "zod";

/** 后端统一错误体 `{ error: { code, message, requestId, details } }`（README「API」）。 */
const errorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string().optional(),
    details: z.unknown().optional(),
  }),
});

export const SESSION_EXPIRED_EVENT = "aguila:session-expired";
/** 当前会话接口自身的 401 只代表「没登录」，不算会话失效。 */
export const SESSION_PATH = "/api/auth/me";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

export interface ApiResult<T> {
  value: T;
  response: Response;
}

/**
 * 底层同源请求：Cookie 自动带上；任何接口（除 /api/auth/me）返回 401 都广播 SESSION_EXPIRED_EVENT，
 * 由会话上下文把人送回登录页。网络失败返回 null，由调用方决定文案。
 */
export async function request(path: string, init: RequestInit = {}): Promise<Response | null> {
  const response = await fetch(path, { credentials: "same-origin", ...init }).catch(() => null);
  if (response?.status === 401 && path !== SESSION_PATH) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  return response;
}

/**
 * 调用同源 /api：响应用 Zod 校验后才交给调用方。
 * 网络失败 / 非 JSON / 不认识的成功体 → 都是 ApiError，message 可直接给用户看。
 */
export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  options: ApiOptions = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await request(path, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  if (!response) {
    throw new ApiError(0, "NETWORK_ERROR", "无法连接服务，请检查网络后重试");
  }

  const text = await response.text();
  if (!response.ok) {
    const parsed = errorBodySchema.safeParse(parseJson(text));
    if (parsed.success) {
      throw new ApiError(
        response.status,
        parsed.data.error.code,
        parsed.data.error.message,
        parsed.data.error.details,
      );
    }
    throw new ApiError(response.status, "HTTP_ERROR", "请求失败，请稍后重试");
  }
  if (response.status === 204 || text === "") {
    return { value: undefined as T, response };
  }
  const result = schema.safeParse(parseJson(text));
  if (!result.success) {
    throw new ApiError(0, "BAD_RESPONSE", "服务返回了无法识别的数据，请稍后重试");
  }
  return { value: result.data, response };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
