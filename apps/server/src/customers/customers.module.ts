import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module.js";
import { CompaniesController, ContactsController } from "./customers.controller.js";
import { CustomersRepository } from "./customers.repository.js";
import { CustomersService } from "./customers.service.js";

// 客户模块只依赖数据库：负责人校验直接读 organization_members，不经 OrgModule
@Module({
  imports: [DbModule],
  controllers: [CompaniesController, ContactsController],
  providers: [CustomersService, CustomersRepository],
})
export class CustomersModule {}
