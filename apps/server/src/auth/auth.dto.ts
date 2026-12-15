import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, Matches } from "class-validator";
import { publicIdPattern, type PublicId } from "../db/public-id.js";

/** 邮箱入参：去首尾空白并转小写（登录与添加成员共用同一条规则）。 */
export class EmailDto {
  @ApiProperty({ description: "邮箱（服务端去空白并转小写）", example: "li.wei@example.com" })
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  @IsEmail()
  email!: string;
}

export class SendCodeDto extends EmailDto {}

export class VerifyCodeDto extends EmailDto {
  @ApiProperty({ description: "6 位数字验证码", example: "012345" })
  @Matches(/^\d{6}$/, { message: "code 必须是 6 位数字" })
  code!: string;
}

export class PublicIdDto {
  @ApiProperty({ description: "对外 id（实体前缀 + 16 位）", example: "usr_7fK3qQ9mZx2PwR5t" })
  id!: string;
}

export class UserDto extends PublicIdDto {
  @ApiProperty({ description: "登录邮箱" })
  email!: string;
}

export class NamedDto extends PublicIdDto {
  @ApiProperty({ description: "名称" })
  name!: string;
}

export class TipsDto {
  @ApiProperty({ description: "「组织名和空间名都可以修改」提示是否已看过（看过后不再出现）" })
  renameHintSeen!: boolean;
}

export class SessionInfoDto {
  @ApiProperty({ type: UserDto })
  user!: UserDto;

  /** AGI-3 Q2=A：登录了但一个组织都不剩时为 null */
  @ApiProperty({ type: NamedDto, nullable: true, description: "当前组织；无组织会话为 null" })
  organization!: NamedDto | null;

  @ApiProperty({ type: NamedDto, nullable: true, description: "当前空间；无组织会话为 null" })
  space!: NamedDto | null;

  @ApiProperty({ type: TipsDto })
  tips!: TipsDto;
}

/** POST /api/auth/verify 的响应：会话信息 + 被移出组织的提示（AGI-3 Q3=A）。 */
export class VerifyResponseDto extends SessionInfoDto {
  @ApiProperty({
    nullable: true,
    example: "林晓的组织",
    description: "上次所在的组织已把本人移除时给组织名，前端提示一次「你已不在「X」」；否则 null",
  })
  removedFromOrganizationName!: string | null;
}

export class SwitchSpaceDto {
  @ApiProperty({ description: "要进入的空间的对外 id", example: "spc_7fK3qQ9mZx2PwR5t" })
  @Matches(new RegExp(publicIdPattern("spc")), { message: "spaceId 必须是空间的对外 id" })
  spaceId!: PublicId<"spc">;
}

export class SendCodeResponseDto {
  @ApiProperty({ description: "验证码有效期（秒）", example: 600 })
  expiresInSeconds!: number;

  @ApiProperty({ description: "多久后可重发（秒）", example: 60 })
  resendAfterSeconds!: number;
}
