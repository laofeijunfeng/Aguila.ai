import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module.js";
import { HealthController } from "./health.controller.js";
import { HealthService } from "./health.service.js";

@Module({ imports: [DbModule], controllers: [HealthController], providers: [HealthService] })
export class HealthModule {}
