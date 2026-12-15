import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module.js";
import { OrganizationsController, SpacesController } from "./org.controller.js";
import { OrgRepository } from "./org.repository.js";
import { OrgService } from "./org.service.js";

@Module({
  imports: [DbModule],
  controllers: [OrganizationsController, SpacesController],
  providers: [OrgService, OrgRepository],
})
export class OrgModule {}
