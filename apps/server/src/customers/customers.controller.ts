import { Body, Controller, Delete, Get, Header, Param, Patch, Post, Query } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiMethodNotAllowedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { OrgAuthContext } from "../auth/auth.types.js";
import { CurrentUser } from "../context/current-user.decorator.js";
import { ErrorResponseDto } from "../health/health.dto.js";
import {
  CompanyDuplicatesDto,
  CompanyDuplicatesQueryDto,
  CompanyEnvelopeDto,
  CompanyListDto,
  CompanyParamsDto,
  ContactEnvelopeDto,
  ContactListDto,
  ContactParamsDto,
  CreateCompanyDto,
  CreateContactDto,
  ListCompaniesQueryDto,
  ListContactsQueryDto,
  UpdateCompanyDto,
  UpdateContactDto,
} from "./customers.dto.js";
import {
  CANNOT_DELETE_MESSAGE,
  COMPANY_NAME_EMPTY_MESSAGE,
  COMPANY_NAME_TOO_LONG_MESSAGE,
  CONTACT_EMAIL_INVALID_MESSAGE,
  CONTACT_JOB_TITLE_TOO_LONG_MESSAGE,
  CONTACT_NAME_EMPTY_MESSAGE,
  CONTACT_NAME_TOO_LONG_MESSAGE,
  CONTACT_PHONE_TOO_LONG_MESSAGE,
  CustomersService,
  DOMAIN_INVALID_MESSAGE,
  NOTES_TOO_LONG_MESSAGE,
  OWNER_NOT_MEMBER_MESSAGE,
  PATCH_EMPTY_MESSAGE,
} from "./customers.service.js";
import type {
  CompanyDuplicates,
  CompanyEnvelope,
  CompanyList,
  ContactEnvelope,
  ContactList,
} from "./customers.types.js";

const NO_SESSION = { type: ErrorResponseDto, description: "没有会话" };
const BAD_QUERY = {
  type: ErrorResponseDto,
  description:
    "VALIDATION_ERROR：查询参数不是字符串、不是对外 id，或超过长度上限（q / name 64、domain 253）",
};
const NOT_FOUND = {
  type: ErrorResponseDto,
  description: "NOT_FOUND：请求的资源不存在（不在本空间或不存在，不区分）",
};
const COMPANY_VALIDATION = `VALIDATION_ERROR：${COMPANY_NAME_EMPTY_MESSAGE} / ${COMPANY_NAME_TOO_LONG_MESSAGE} / ${DOMAIN_INVALID_MESSAGE} / ${NOTES_TOO_LONG_MESSAGE}`;
const COMPANY_BAD_REQUEST = {
  type: ErrorResponseDto,
  description: `${COMPANY_VALIDATION}；OWNER_NOT_MEMBER：${OWNER_NOT_MEMBER_MESSAGE}`,
};
const COMPANY_BAD_ID = {
  type: ErrorResponseDto,
  description: "VALIDATION_ERROR：id 不是公司的对外 id（cmp_ 前缀）",
};
const COMPANY_BAD_PATCH = {
  type: ErrorResponseDto,
  description: `${COMPANY_VALIDATION}；${PATCH_EMPTY_MESSAGE}；OWNER_NOT_MEMBER：${OWNER_NOT_MEMBER_MESSAGE}`,
};
const CONTACT_VALIDATION = `VALIDATION_ERROR：${CONTACT_NAME_EMPTY_MESSAGE} / ${CONTACT_NAME_TOO_LONG_MESSAGE} / ${CONTACT_EMAIL_INVALID_MESSAGE} / ${CONTACT_PHONE_TOO_LONG_MESSAGE} / ${CONTACT_JOB_TITLE_TOO_LONG_MESSAGE}`;
const CONTACT_BAD_REQUEST = { type: ErrorResponseDto, description: CONTACT_VALIDATION };
const CONTACT_BAD_ID = {
  type: ErrorResponseDto,
  description: "VALIDATION_ERROR：id 不是联系人的对外 id（ctc_ 前缀）",
};
const CONTACT_BAD_PATCH = {
  type: ErrorResponseDto,
  description: `${CONTACT_VALIDATION}；${PATCH_EMPTY_MESSAGE}`,
};
/** Q6=A：公司与联系人只能读和改，不能删；DELETE 路由的响应头与文档都写明。 */
const ALLOW_READ_UPDATE = "GET, PATCH";

@ApiTags("companies")
@Controller("companies")
export class CompaniesController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({
    summary:
      "客户列表（AGI-4）：本空间全部公司，不分页；q 按名称不分大小写子串；库内按 name, id 排序，前端再按拼音排",
  })
  @ApiQuery({
    name: "q",
    required: false,
    description: "按名称搜索：去首尾空白，空 = 不过滤；% _ \\ 按字面匹配",
    example: "星河",
  })
  @ApiOkResponse({ type: CompanyListDto })
  @ApiBadRequestResponse(BAD_QUERY)
  @ApiUnauthorizedResponse(NO_SESSION)
  list(
    @CurrentUser() auth: OrgAuthContext,
    @Query() query: ListCompaniesQueryDto,
  ): Promise<CompanyList> {
    return this.customers.listCompanies(auth, query.q);
  }

  @Get("duplicates")
  @ApiOperation({
    summary:
      "同名 / 同域名提示（AGI-4，只提示不拦）：名称去首尾空白后完全相同（区分大小写）、域名去首尾空白并转小写后完全相同；缺省或空白 → 空数组",
  })
  @ApiQuery({ name: "name", required: false, description: "要比对的公司名称", example: "星河智造" })
  @ApiQuery({ name: "domain", required: false, description: "要比对的域名", example: "acme.com" })
  @ApiOkResponse({ type: CompanyDuplicatesDto })
  @ApiBadRequestResponse(BAD_QUERY)
  @ApiUnauthorizedResponse(NO_SESSION)
  duplicates(
    @CurrentUser() auth: OrgAuthContext,
    @Query() query: CompanyDuplicatesQueryDto,
  ): Promise<CompanyDuplicates> {
    return this.customers.findDuplicates(auth, query);
  }

  @Post()
  @ApiOperation({
    summary:
      "新建公司：只需名称（允许重名）；负责人缺省为当前用户；域名规范化后入库；同一事务写一条 created 事件并刷新最近活动时间",
  })
  @ApiCreatedResponse({ type: CompanyEnvelopeDto, description: "新建的公司" })
  @ApiBadRequestResponse(COMPANY_BAD_REQUEST)
  @ApiUnauthorizedResponse(NO_SESSION)
  create(
    @CurrentUser() auth: OrgAuthContext,
    @Body() dto: CreateCompanyDto,
  ): Promise<CompanyEnvelope> {
    return this.customers.createCompany(auth, dto);
  }

  @Get(":id")
  @ApiOperation({ summary: "公司详情（id 为对外 id，必须在本空间）" })
  @ApiOkResponse({ type: CompanyEnvelopeDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiBadRequestResponse(COMPANY_BAD_ID)
  get(
    @CurrentUser() auth: OrgAuthContext,
    @Param() params: CompanyParamsDto,
  ): Promise<CompanyEnvelope> {
    return this.customers.getCompany(auth, params.id);
  }

  @Patch(":id")
  @ApiOperation({
    summary:
      "改公司（名称 / 域名 / 负责人 / 备注，至少一项）：与现值相同的字段不算变化；没有变化不写事件、不刷新最近活动时间",
  })
  @ApiOkResponse({ type: CompanyEnvelopeDto, description: "改后的公司；没有变化时与 GET 相同" })
  @ApiBadRequestResponse(COMPANY_BAD_PATCH)
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  update(
    @CurrentUser() auth: OrgAuthContext,
    @Param() params: CompanyParamsDto,
    @Body() dto: UpdateCompanyDto,
  ): Promise<CompanyEnvelope> {
    return this.customers.updateCompany(auth, params.id, dto);
  }

  @Delete(":id")
  @ApiOperation({
    summary: "删除公司——恒拒绝",
    description: `${CANNOT_DELETE_MESSAGE}接口存在只为给出口径一致的拒绝；仓库里没有删除路径。`,
  })
  @ApiMethodNotAllowedResponse({
    type: ErrorResponseDto,
    description: `CANNOT_DELETE：${CANNOT_DELETE_MESSAGE}不查库——id 是否存在都是 405`,
    headers: {
      Allow: {
        description: "这家公司支持的方法",
        schema: { type: "string" },
        example: ALLOW_READ_UPDATE,
      },
    },
  })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiBadRequestResponse(COMPANY_BAD_ID)
  @Header("Allow", ALLOW_READ_UPDATE)
  remove(@Param() params: CompanyParamsDto): Promise<never> {
    // 路径参数只为触发格式校验（不是 cmp_ 对外 id → 400）；存不存在都拒绝，所以不查库
    void params;
    return this.customers.refuseDelete();
  }
}

@ApiTags("contacts")
@Controller("contacts")
export class ContactsController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({
    summary:
      "联系人列表（AGI-4）：本空间全部联系人，不分页；q 按姓名 / 邮箱 / 所属公司名不分大小写子串；companyId 过滤（不在本空间 → 404）；库内按 name, id 排序",
  })
  @ApiQuery({
    name: "q",
    required: false,
    description: "搜索：去首尾空白，空 = 不过滤；% _ \\ 按字面匹配",
    example: "王芳",
  })
  @ApiQuery({
    name: "companyId",
    required: false,
    description: "只取这家公司的联系人（公司的对外 id）",
    example: "cmp_7fK3qQ9mZx2PwR5t",
  })
  @ApiOkResponse({ type: ContactListDto })
  @ApiBadRequestResponse(BAD_QUERY)
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  list(
    @CurrentUser() auth: OrgAuthContext,
    @Query() query: ListContactsQueryDto,
  ): Promise<ContactList> {
    return this.customers.listContacts(auth, query);
  }

  @Post()
  @ApiOperation({
    summary:
      "新建联系人：只需姓名；可挂所属公司（不在本空间 → 404）；邮箱去空白转小写；同一事务写一条 created 事件并刷新所属公司的最近活动时间",
  })
  @ApiCreatedResponse({ type: ContactEnvelopeDto, description: "新建的联系人" })
  @ApiBadRequestResponse(CONTACT_BAD_REQUEST)
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  create(
    @CurrentUser() auth: OrgAuthContext,
    @Body() dto: CreateContactDto,
  ): Promise<ContactEnvelope> {
    return this.customers.createContact(auth, dto);
  }

  @Get(":id")
  @ApiOperation({ summary: "联系人详情（id 为对外 id，必须在本空间）" })
  @ApiOkResponse({ type: ContactEnvelopeDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiBadRequestResponse(CONTACT_BAD_ID)
  get(
    @CurrentUser() auth: OrgAuthContext,
    @Param() params: ContactParamsDto,
  ): Promise<ContactEnvelope> {
    return this.customers.getContact(auth, params.id);
  }

  @Patch(":id")
  @ApiOperation({
    summary:
      "改联系人（姓名 / 邮箱 / 电话 / 职位 / 所属公司，至少一项；companyId: null = 改成无所属公司）：没有变化不写事件；事件挂在改后所属的公司上",
  })
  @ApiOkResponse({ type: ContactEnvelopeDto, description: "改后的联系人；没有变化时与 GET 相同" })
  @ApiBadRequestResponse(CONTACT_BAD_PATCH)
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  update(
    @CurrentUser() auth: OrgAuthContext,
    @Param() params: ContactParamsDto,
    @Body() dto: UpdateContactDto,
  ): Promise<ContactEnvelope> {
    return this.customers.updateContact(auth, params.id, dto);
  }

  @Delete(":id")
  @ApiOperation({
    summary: "删除联系人——恒拒绝",
    description: `${CANNOT_DELETE_MESSAGE}接口存在只为给出口径一致的拒绝；仓库里没有删除路径。`,
  })
  @ApiMethodNotAllowedResponse({
    type: ErrorResponseDto,
    description: `CANNOT_DELETE：${CANNOT_DELETE_MESSAGE}不查库——id 是否存在都是 405`,
    headers: {
      Allow: {
        description: "这个联系人支持的方法",
        schema: { type: "string" },
        example: ALLOW_READ_UPDATE,
      },
    },
  })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiBadRequestResponse(CONTACT_BAD_ID)
  @Header("Allow", ALLOW_READ_UPDATE)
  remove(@Param() params: ContactParamsDto): Promise<never> {
    // 同公司：路径参数只为触发格式校验（不是 ctc_ 对外 id → 400）
    void params;
    return this.customers.refuseDelete();
  }
}
