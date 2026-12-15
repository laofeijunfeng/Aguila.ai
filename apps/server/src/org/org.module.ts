import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { DbModule } from "../db/db.module.js";
import { OrganizationsController, SpacesController } from "./org.controller.js";
import { OrgRepository } from "./org.repository.js";
import { OrgService } from "./org.service.js";

// 组织模块依赖认证模块：成员管理要用登录链路里的成员关系查询、个人组织创建与会话改绑（AuthModule 导出）
@Module({
  imports: [DbModule, AuthModule],
  controllers: [OrganizationsController, SpacesController],
  providers: [OrgService, OrgRepository],
})
export class OrgModule {}
