import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, Matches } from "class-validator";

class EmailDto {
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

export class SessionInfoDto {
  @ApiProperty({ type: UserDto })
  user!: UserDto;

  @ApiProperty({ type: NamedDto })
  organization!: NamedDto;

  @ApiProperty({ type: NamedDto })
  space!: NamedDto;
}

export class SendCodeResponseDto {
  @ApiProperty({ description: "验证码有效期（秒）", example: 600 })
  expiresInSeconds!: number;

  @ApiProperty({ description: "多久后可重发（秒）", example: 60 })
  resendAfterSeconds!: number;
}
