import { ApiProperty } from "@nestjs/swagger";
import { IsString, Matches } from "class-validator";
import { publicIdPattern, type PublicId } from "../db/public-id.js";
import type { OrgRole, SpaceSummary } from "./org.types.js";

/** 名称只校验类型；非空与长度规则在 OrgService（单一来源，接口与将来的助理工具共用）。 */
export class RenameSpaceDto {
  @ApiProperty({
    description: "新空间名（服务端去首尾空白；1–64 字符；允许重名）",
    example: "华东销售空间",
  })
  @IsString({ message: "名称必须是字符串" })
  name!: string;
}

export class RenameOrganizationDto {
  @ApiProperty({
    description: "新组织名（服务端去首尾空白；1–64 字符；允许重名）",
    example: "林晓的销售团队",
  })
  @IsString({ message: "名称必须是字符串" })
  name!: string;
}

export class CreateSpaceDto {
  @ApiProperty({
    description: "空间名（0.0.1 不会被创建：每个组织只能有一个空间）",
    example: "第二个空间",
  })
  @IsString({ message: "名称必须是字符串" })
  name!: string;
}

export class SpaceParamsDto {
  @ApiProperty({ description: "空间的对外 id", example: "spc_7fK3qQ9mZx2PwR5t" })
  @Matches(new RegExp(publicIdPattern("spc")), { message: "spaceId 必须是空间的对外 id" })
  spaceId!: PublicId<"spc">;
}

class NamedDto {
  @ApiProperty({ description: "对外 id（实体前缀 + 16 位）", example: "spc_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "名称" })
  name!: string;
}

export class OrganizationDto extends NamedDto {}

export class SpaceSummaryDto extends NamedDto {
  @ApiProperty({ description: "是否组织默认空间（0.0.1 恒为 true）" })
  isDefault!: boolean;

  @ApiProperty({ description: "是否当前会话所在空间" })
  isCurrent!: boolean;
}

export class OrganizationOverviewDto {
  @ApiProperty({ type: OrganizationDto })
  organization!: { id: string; name: string };

  @ApiProperty({ enum: ["admin", "member"], description: "调用者在当前组织的角色" })
  role!: OrgRole;

  @ApiProperty({ type: [SpaceSummaryDto] })
  spaces!: SpaceSummary[];
}

class MemberUserDto {
  @ApiProperty({ description: "成员用户的对外 id", example: "usr_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "登录邮箱" })
  email!: string;
}

export class MemberSummaryDto {
  @ApiProperty({ description: "成员关系的对外 id", example: "mem_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ type: MemberUserDto })
  user!: { id: string; email: string };

  @ApiProperty({ enum: ["admin", "member"] })
  role!: OrgRole;

  @ApiProperty({ format: "date-time", description: "加入组织的时间（ISO 8601）" })
  joinedAt!: string;
}

export class MemberListDto {
  @ApiProperty({ type: [MemberSummaryDto] })
  members!: MemberSummaryDto[];
}
