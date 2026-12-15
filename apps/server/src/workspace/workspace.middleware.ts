import { Injectable, NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import {
  RequestContextService,
  parseWorkspaceId,
  WORKSPACE_ID_HEADER,
} from "./request-context.service.js";

/**
 * workspace 上下文占位：解析 X-Workspace-Id 写入请求对象与 AsyncLocalStorage。
 * 本期不鉴权、不隔离——真正的 workspace 归属随 R20–R22（登录、组织、空间、成员）落地。
 */
@Injectable()
export class WorkspaceMiddleware implements NestMiddleware {
  constructor(private readonly context: RequestContextService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const workspaceId = parseWorkspaceId(req.headers[WORKSPACE_ID_HEADER]);
    req.workspaceId = workspaceId ?? undefined;
    this.context.run({ workspaceId }, next);
  }
}
