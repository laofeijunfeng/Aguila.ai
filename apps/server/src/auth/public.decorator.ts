import { CustomDecorator, SetMetadata } from "@nestjs/common";

export const IS_PUBLIC = "isPublic";

/** 公开路由：全局 AuthGuard 放行，不需要会话（健康检查、发码、验证、退出）。 */
export const Public = (): CustomDecorator<string> => SetMetadata(IS_PUBLIC, true);
