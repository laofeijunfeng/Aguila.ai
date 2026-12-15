import { Module } from "@nestjs/common";
import { RequestContextService } from "./request-context.service.js";
import { WorkspaceMiddleware } from "./workspace.middleware.js";

@Module({
  providers: [RequestContextService, WorkspaceMiddleware],
  exports: [RequestContextService, WorkspaceMiddleware],
})
export class WorkspaceModule {}
