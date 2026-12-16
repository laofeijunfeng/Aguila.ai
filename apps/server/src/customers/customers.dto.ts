import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsString, Matches, MaxLength, ValidateIf } from "class-validator";
import { publicIdPattern, type PublicId } from "../db/public-id.js";
import type { Company, CompanyRef, Contact } from "./customers.types.js";

/** 查询参数的长度上限（入参类型校验）；正文里的业务长度规则在 CustomersService（单一来源）。 */
const QUERY_MAX_LENGTH = 64;
const QUERY_DOMAIN_MAX_LENGTH = 253;

/**
 * 可选字段：没给（undefined）不校验，给了就按其余装饰器校验。不用 @IsOptional，因为它把 null 也当成「没给」；
 * 客户字段都不收 null，只有 PATCH 联系人的 companyId 用 null 表示「改成无所属公司」。
 */
const ifProvided = (): PropertyDecorator => ValidateIf((_, value) => value !== undefined);
const ifProvidedOrNull = (): PropertyDecorator =>
  ValidateIf((_, value) => value !== undefined && value !== null);

export class CompanyParamsDto {
  @ApiProperty({ description: "公司的对外 id", example: "cmp_7fK3qQ9mZx2PwR5t" })
  @Matches(new RegExp(publicIdPattern("cmp")), { message: "id 必须是公司的对外 id" })
  id!: PublicId<"cmp">;
}

export class ContactParamsDto {
  @ApiProperty({ description: "联系人的对外 id", example: "ctc_7fK3qQ9mZx2PwR5t" })
  @Matches(new RegExp(publicIdPattern("ctc")), { message: "id 必须是联系人的对外 id" })
  id!: PublicId<"ctc">;
}

export class ListCompaniesQueryDto {
  @ApiPropertyOptional({
    description: "按名称搜索：去首尾空白后不分大小写子串；% _ \\ 按字面匹配",
    example: "星河",
  })
  @ifProvided()
  @IsString({ message: "q 必须是字符串" })
  @MaxLength(QUERY_MAX_LENGTH, { message: `q 最多 ${QUERY_MAX_LENGTH} 个字符` })
  q?: string;
}

export class CompanyDuplicatesQueryDto {
  @ApiPropertyOptional({
    description: "用于比对的公司名称：去首尾空白后完全相同（区分大小写）才命中",
  })
  @ifProvided()
  @IsString({ message: "name 必须是字符串" })
  @MaxLength(QUERY_MAX_LENGTH, { message: `name 最多 ${QUERY_MAX_LENGTH} 个字符` })
  name?: string;

  @ApiPropertyOptional({
    description: "用于比对的域名：去首尾空白并转小写后完全相同才命中",
    example: "acme.com",
  })
  @ifProvided()
  @IsString({ message: "domain 必须是字符串" })
  @MaxLength(QUERY_DOMAIN_MAX_LENGTH, { message: `domain 最多 ${QUERY_DOMAIN_MAX_LENGTH} 个字符` })
  domain?: string;
}

/**
 * 公司正文里的可写字段。名称只校验类型；非空与长度规则在 CustomersService（接口与将来的助理工具共用）。
 * PATCH 时全部可选、只带要改的字段；所以基类不收 name，由创建 / 修改两个 DTO 各自声明。
 */
class CompanyWritableDto {
  @ApiPropertyOptional({
    description:
      "域名（可空）；服务端规范化：去首尾空白、去 http(s):// 与路径 / 查询 / 锚点、转小写",
    example: "example.com",
  })
  @ifProvided()
  @IsString({ message: "域名必须是字符串" })
  domain?: string;

  @ApiPropertyOptional({
    description: "负责人的用户对外 id；创建时缺省为当前用户；必须是本组织的正式成员",
    example: "usr_7fK3qQ9mZx2PwR5t",
  })
  @ifProvided()
  @Matches(new RegExp(publicIdPattern("usr")), { message: "ownerUserId 必须是用户的对外 id" })
  ownerUserId?: PublicId<"usr">;

  @ApiPropertyOptional({ description: "备注（不 trim；最多 2000 字符）" })
  @ifProvided()
  @IsString({ message: "备注必须是字符串" })
  notes?: string;
}

export class CreateCompanyDto extends CompanyWritableDto {
  @ApiProperty({
    description: "公司名称（服务端去首尾空白；1–64 字符；允许重名）",
    example: "星河智造",
  })
  @IsString({ message: "名称必须是字符串" })
  name!: string;
}

export class UpdateCompanyDto extends CompanyWritableDto {
  @ApiPropertyOptional({
    description: "新公司名称（服务端去首尾空白；1–64 字符；允许重名）",
    example: "星河智造",
  })
  @ifProvided()
  @IsString({ message: "名称必须是字符串" })
  name?: string;
}

export class ListContactsQueryDto {
  @ApiPropertyOptional({
    description: "搜索：去首尾空白后按姓名 / 邮箱 / 所属公司名不分大小写子串；% _ \\ 按字面匹配",
    example: "王芳",
  })
  @ifProvided()
  @IsString({ message: "q 必须是字符串" })
  @MaxLength(QUERY_MAX_LENGTH, { message: `q 最多 ${QUERY_MAX_LENGTH} 个字符` })
  q?: string;

  @ApiPropertyOptional({
    description: "只取这家公司的联系人；公司不在本空间 → 404",
    example: "cmp_7fK3qQ9mZx2PwR5t",
  })
  @ifProvided()
  @Matches(new RegExp(publicIdPattern("cmp")), { message: "companyId 必须是公司的对外 id" })
  companyId?: PublicId<"cmp">;
}

/** 联系人正文里的可写字段（姓名由创建 / 修改两个 DTO 各自声明，原因同公司）。 */
class ContactWritableDto {
  @ApiPropertyOptional({
    description: "邮箱（可空）；服务端去首尾空白并转小写；非空必须是合法邮箱",
    example: "wang.fang@example.com",
  })
  @ifProvided()
  @IsString({ message: "邮箱必须是字符串" })
  email?: string;

  @ApiPropertyOptional({
    description: "电话（可空；不 trim；最多 32 字符）",
    example: "13800000000",
  })
  @ifProvided()
  @IsString({ message: "电话必须是字符串" })
  phone?: string;

  @ApiPropertyOptional({ description: "职位（可空；不 trim；最多 64 字符）", example: "采购总监" })
  @ifProvided()
  @IsString({ message: "职位必须是字符串" })
  jobTitle?: string;
}

export class CreateContactDto extends ContactWritableDto {
  @ApiProperty({ description: "联系人姓名（服务端去首尾空白；1–64 字符）", example: "王芳" })
  @IsString({ message: "姓名必须是字符串" })
  name!: string;

  @ApiPropertyOptional({
    description: "所属公司的对外 id（可空）；公司不在本空间 → 404",
    example: "cmp_7fK3qQ9mZx2PwR5t",
  })
  @ifProvided()
  @Matches(new RegExp(publicIdPattern("cmp")), { message: "companyId 必须是公司的对外 id" })
  companyId?: PublicId<"cmp">;
}

export class UpdateContactDto extends ContactWritableDto {
  @ApiPropertyOptional({ description: "新姓名（服务端去首尾空白；1–64 字符）", example: "王芳" })
  @ifProvided()
  @IsString({ message: "姓名必须是字符串" })
  name?: string;

  @ApiPropertyOptional({
    description: "所属公司的对外 id；null 表示改成无所属公司。公司不在本空间 → 404",
    example: "cmp_7fK3qQ9mZx2PwR5t",
    nullable: true,
  })
  @ifProvidedOrNull()
  @Matches(new RegExp(publicIdPattern("cmp")), { message: "companyId 必须是公司的对外 id" })
  companyId?: PublicId<"cmp"> | null;
}

class OwnerRefDto {
  @ApiProperty({ description: "负责人的用户对外 id", example: "usr_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "登录邮箱" })
  email!: string;

  @ApiProperty({ description: "已被移出当前组织（读时按成员关系判断）；为 true 时仍可改派" })
  removed!: boolean;
}

export class CompanyRefDto {
  @ApiProperty({ description: "公司的对外 id", example: "cmp_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "公司名称" })
  name!: string;

  @ApiProperty({ description: "规范化后的小写域名；没填为空串" })
  domain!: string;
}

export class CompanyDto {
  @ApiProperty({ description: "公司的对外 id", example: "cmp_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "公司名称" })
  name!: string;

  @ApiProperty({ description: "规范化后的小写域名；没填为空串" })
  domain!: string;

  @ApiProperty({ description: "备注" })
  notes!: string;

  @ApiProperty({
    type: OwnerRefDto,
    nullable: true,
    description: "负责人；null 只在用户被删后出现",
  })
  owner!: Company["owner"];

  @ApiProperty({
    format: "date-time",
    description: "最近活动时间（ISO 8601）：本公司、它的联系人的任何新建或修改都会刷新",
  })
  lastActivityAt!: string;

  @ApiProperty({ format: "date-time", description: "创建时间（ISO 8601）" })
  createdAt!: string;
}

export class CompanyListDto {
  @ApiProperty({
    type: [CompanyDto],
    description: "本空间的全部公司，不分页；库内按 name, id 排序（前端再按拼音排）",
  })
  companies!: Company[];
}

export class CompanyEnvelopeDto {
  @ApiProperty({ type: CompanyDto })
  company!: Company;
}

export class CompanyDuplicatesDto {
  @ApiProperty({
    type: [CompanyRefDto],
    description: "与 name 去首尾空白后完全相同的公司（区分大小写）",
  })
  byName!: CompanyRef[];

  @ApiProperty({
    type: [CompanyRefDto],
    description: "与 domain 去首尾空白并转小写后完全相同的公司",
  })
  byDomain!: CompanyRef[];
}

export class ContactDto {
  @ApiProperty({ description: "联系人的对外 id", example: "ctc_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "姓名" })
  name!: string;

  @ApiProperty({ description: "邮箱；没填为空串" })
  email!: string;

  @ApiProperty({ description: "电话；没填为空串" })
  phone!: string;

  @ApiProperty({ description: "职位；没填为空串" })
  jobTitle!: string;

  @ApiProperty({
    type: CompanyRefDto,
    nullable: true,
    description: "所属公司；不属于任何公司时为 null",
  })
  company!: CompanyRef | null;

  @ApiProperty({ format: "date-time", description: "创建时间（ISO 8601）" })
  createdAt!: string;
}

export class ContactListDto {
  @ApiProperty({
    type: [ContactDto],
    description: "本空间的全部联系人（可按 q / companyId 过滤），不分页；库内按 name, id 排序",
  })
  contacts!: Contact[];
}

export class ContactEnvelopeDto {
  @ApiProperty({ type: ContactDto })
  contact!: Contact;
}
