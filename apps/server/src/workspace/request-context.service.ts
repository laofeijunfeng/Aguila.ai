import { Injectable } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestContext {
  /** 已校验为 UUID 的 workspace 标识；未提供或非法时为 null。本期只占位，不做鉴权与隔离。 */
  workspaceId: string | null;
}

export const WORKSPACE_ID_HEADER = "x-workspace-id";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** 从请求头解析 workspace ID：只接受 UUID，其余一律 null（不猜测、不拒绝）。 */
export function parseWorkspaceId(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && UUID_PATTERN.test(value) ? value : null;
}

@Injectable()
export class RequestContextService {
  private readonly storage = new AsyncLocalStorage<RequestContext>();

  get current(): RequestContext | undefined {
    return this.storage.getStore();
  }

  get workspaceId(): string | null {
    return this.current?.workspaceId ?? null;
  }

  run<T>(context: RequestContext, fn: () => T): T {
    return this.storage.run(context, fn);
  }
}
