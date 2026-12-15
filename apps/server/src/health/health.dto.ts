import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class DatabaseCheckDto {
  @ApiProperty({ enum: ["ok", "error"], description: "数据库探测结果" })
  status!: "ok" | "error";

  @ApiProperty({ type: Number, description: "探测耗时（毫秒）" })
  latencyMs!: number;
}

export class HealthResponseDto {
  @ApiProperty({
    enum: ["ok", "degraded"],
    description: "ok：进程与数据库均正常；degraded：数据库不可用",
  })
  status!: "ok" | "degraded";

  @ApiProperty({ description: "服务版本（package.json version）" })
  version!: string;

  @ApiProperty({ format: "date-time", description: "响应时间（ISO 8601）" })
  timestamp!: string;

  @ApiProperty({ type: Number, description: "进程运行时长（秒）" })
  uptimeSeconds!: number;

  @ApiProperty({ type: DatabaseCheckDto, nullable: false })
  checks!: { database: DatabaseCheckDto };
}

export class ErrorBodyDto {
  @ApiProperty({ description: "机器可读错误码" })
  code!: string;

  @ApiProperty({ description: "中文用户可读文案" })
  message!: string;

  @ApiProperty({ description: "请求 ID，与响应头 X-Request-Id 一致" })
  requestId!: string;

  @ApiPropertyOptional({ description: "附加信息（如字段校验错误列表）" })
  details?: unknown;
}

export class ErrorResponseDto {
  @ApiProperty({ type: ErrorBodyDto })
  error!: ErrorBodyDto;
}
