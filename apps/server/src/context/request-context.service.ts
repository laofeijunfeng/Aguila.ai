import { Injectable } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Pk } from "../db/public-id.js";

/**
 * 请求上下文：由会话派生（AGI-1 起），repository 层按 spaceId 统一过滤业务数据。
 * 公开路由或未登录时三个 id 都是 null。
 */
export interface RequestContext {
  userId: Pk | null;
  organizationId: Pk | null;
  spaceId: Pk | null;
}

@Injectable()
export class RequestContextService {
  private readonly storage = new AsyncLocalStorage<RequestContext>();

  get current(): RequestContext | undefined {
    return this.storage.getStore();
  }

  get userId(): Pk | null {
    return this.current?.userId ?? null;
  }

  get organizationId(): Pk | null {
    return this.current?.organizationId ?? null;
  }

  get spaceId(): Pk | null {
    return this.current?.spaceId ?? null;
  }

  run<T>(context: RequestContext, fn: () => T): T {
    return this.storage.run(context, fn);
  }
}
