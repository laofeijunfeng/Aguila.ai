import { Controller, Get, HttpCode, Res } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import type { Response } from "express";
import { HealthResponseDto } from "./health.dto.js";
import { HealthService } from "./health.service.js";
import type { HealthResponse } from "./health.types.js";
import { Public } from "../auth/public.decorator.js";

@ApiTags("health")
@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: "健康检查（进程 + 数据库）" })
  @ApiOkResponse({ type: HealthResponseDto, description: "服务正常" })
  @ApiServiceUnavailableResponse({ type: HealthResponseDto, description: "数据库不可用" })
  async getHealth(@Res({ passthrough: true }) response: Response): Promise<HealthResponse> {
    const result = await this.health.check();
    if (result.status === "degraded") {
      response.status(503);
    }
    return result;
  }
}
