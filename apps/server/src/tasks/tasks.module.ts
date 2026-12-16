import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module.js";
import { TasksController } from "./tasks.controller.js";
import { TasksRepository } from "./tasks.repository.js";
import { TasksService } from "./tasks.service.js";

// 任务模块只依赖数据库：指派人校验直接读 organization_members，事件直接写 activities（同客户模块的先例）
@Module({
  imports: [DbModule],
  controllers: [TasksController],
  providers: [TasksService, TasksRepository],
})
export class TasksModule {}
