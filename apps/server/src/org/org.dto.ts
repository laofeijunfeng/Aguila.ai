import { ApiProperty } from "@nestjs/swagger";
import { IsIn, IsString, Matches } from "class-validator";
import { EmailDto } from "../auth/auth.dto.js";
import type { OrgRole } from "../auth/auth.types.js";
import { publicIdPattern, publicIdPatternAny, type PublicId } from "../db/public-id.js";
import type { JoinedOrganization, MemberItem, Person, SpaceSummary } from "./org.types.js";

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

/** AGI-3：添加成员只收邮箱（服务端去空白并转小写）；未注册邮箱也允许。 */
export class AddMemberDto extends EmailDto {}

export class MemberParamsDto {
  @ApiProperty({
    description: "成员行的对外 id：正式成员 mem_ 或待加入记录 pdm_",
    example: "mem_7fK3qQ9mZx2PwR5t",
  })
  @Matches(new RegExp(publicIdPatternAny("mem", "pdm")), {
    message: "id 必须是成员或待加入记录的对外 id",
  })
  id!: PublicId<"mem"> | PublicId<"pdm">;
}

export class UpdateMemberRoleDto {
  @ApiProperty({ enum: ["admin", "member"], description: "新角色" })
  @IsIn(["admin", "member"], { message: "角色只能是 admin 或 member" })
  role!: OrgRole;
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

export class JoinedOrganizationDto {
  @ApiProperty({ description: "组织的对外 id", example: "org_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "组织名" })
  name!: string;

  @ApiProperty({ enum: ["admin", "member"], description: "本人在该组织的角色" })
  role!: OrgRole;

  @ApiProperty({ type: [SpaceSummaryDto] })
  spaces!: SpaceSummary[];
}

export class JoinedOrganizationListDto {
  @ApiProperty({ type: [JoinedOrganizationDto], description: "本人加入的全部组织，按加入时间升序" })
  organizations!: JoinedOrganization[];
}

export class MemberItemDto {
  @ApiProperty({ description: "成员行的对外 id（正式成员 mem_ / 待加入记录 pdm_）" })
  id!: string;

  @ApiProperty({
    enum: ["pending", "active"],
    description: "待加入（对方还没用该邮箱登录）或正式成员",
  })
  status!: MemberItem["status"];

  @ApiProperty({ description: "登录邮箱" })
  email!: string;

  @ApiProperty({ nullable: true, description: "用户对外 id；待加入时为 null" })
  userId!: string | null;

  @ApiProperty({ enum: ["admin", "member"] })
  role!: OrgRole;

  @ApiProperty({ format: "date-time", description: "添加到列表的时间（ISO 8601）" })
  createdAt!: string;

  @ApiProperty({
    format: "date-time",
    nullable: true,
    description: "加入组织的时间（ISO 8601）；待加入时为 null",
  })
  joinedAt!: string | null;
}

export class MemberListDto {
  @ApiProperty({ type: [MemberItemDto] })
  members!: MemberItem[];
}

export class MemberEnvelopeDto {
  @ApiProperty({ type: MemberItemDto })
  member!: MemberItem;
}

/** AGI-4 Q3=A：成员目录的一行——只有对外 id 与邮箱。 */
export class PersonDto {
  @ApiProperty({
    description: "用户的对外 id（选负责人时作为 ownerUserId 传回）",
    example: "usr_7fK3qQ9mZx2PwR5t",
  })
  id!: string;

  @ApiProperty({ description: "登录邮箱" })
  email!: string;
}

export class PersonListDto {
  @ApiProperty({
    type: [PersonDto],
    description: "本组织全部正式成员，按邮箱升序；不含待加入、不含角色",
  })
  people!: Person[];
}
