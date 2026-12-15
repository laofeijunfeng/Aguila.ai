import { createParamDecorator, ExecutionContext } from "@nestjs/common";

/** 取当前请求的 workspace ID（占位）；未提供时为 null。 */
export const CurrentWorkspaceId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | null => {
    const request = ctx.switchToHttp().getRequest<{ workspaceId?: string }>();
    return request.workspaceId ?? null;
  },
);
