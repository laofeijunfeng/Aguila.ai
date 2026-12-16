import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { Request } from "express";
import { AllowWithoutOrganization } from "../auth/allow-without-organization.decorator.js";
import type { OrgAuthContext } from "../auth/auth.types.js";
import { SessionInfoDto } from "../auth/auth.dto.js";
import { ApiException } from "../common/api.exception.js";
import { CurrentUser } from "../context/current-user.decorator.js";
import { ErrorResponseDto } from "../health/health.dto.js";
import {
  AddMemberDto,
  CreateSpaceDto,
  JoinedOrganizationListDto,
  MemberEnvelopeDto,
  MemberListDto,
  MemberParamsDto,
  OrganizationDto,
  OrganizationOverviewDto,
  PersonListDto,
  RenameOrganizationDto,
  RenameSpaceDto,
  SpaceParamsDto,
  SpaceSummaryDto,
  UpdateMemberRoleDto,
} from "./org.dto.js";
import {
  ALREADY_IN_ORGANIZATION_MESSAGE,
  ALREADY_MEMBER_MESSAGE,
  CANNOT_REMOVE_SELF_MESSAGE,
  LAST_ADMIN_MESSAGE,
  OrgService,
  SPACE_LIMIT_MESSAGE,
} from "./org.service.js";
import type {
  JoinedOrganizationList,
  MemberEnvelope,
  MemberList,
  NamedEntity,
  OrganizationOverview,
  PersonList,
} from "./org.types.js";

const NO_SESSION = { type: ErrorResponseDto, description: "没有会话" };
const BAD_NAME = { type: ErrorResponseDto, description: "名称为空或超过 64 个字符" };
const NOT_ADMIN = { type: ErrorResponseDto, description: "FORBIDDEN：不是组织管理员" };

@ApiTags("organizations")
@Controller("organizations")
export class OrganizationsController {
  constructor(private readonly org: OrgService) {}

  @Get()
  @ApiOperation({ summary: "我加入的全部组织及各自的空间（AGI-3 切换器分组菜单；id 为对外 id）" })
  @ApiOkResponse({ type: JoinedOrganizationListDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  listMine(@CurrentUser() auth: OrgAuthContext): Promise<JoinedOrganizationList> {
    return this.org.listMyOrganizations(auth);
  }

  @AllowWithoutOrganization()
  @Post()
  @ApiOperation({
    summary: "创建组织（AGI-3 Q2=A）：仅无组织会话可用——建个人组织 + 默认空间并绑定当前会话",
  })
  @ApiCreatedResponse({
    type: SessionInfoDto,
    description: "绑定后的会话信息（与 /api/auth/me 同形状）",
  })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: `ALREADY_IN_ORGANIZATION：${ALREADY_IN_ORGANIZATION_MESSAGE}`,
  })
  async create(@Req() request: Request) {
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    return this.org.createPersonalOrganization(request.auth);
  }

  @Get("current")
  @ApiOperation({ summary: "当前组织概览：组织名、我的角色、空间列表（id 为对外 id）" })
  @ApiOkResponse({ type: OrganizationOverviewDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  overview(@CurrentUser() auth: OrgAuthContext): Promise<OrganizationOverview> {
    return this.org.getOverview(auth);
  }

  @Get("current/people")
  @ApiOperation({
    summary:
      "成员目录（AGI-4 Q3=A）：本组织全部正式成员的对外 id 与邮箱，按邮箱升序；任何成员可读，不含待加入",
  })
  @ApiOkResponse({ type: PersonListDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  people(@CurrentUser() auth: OrgAuthContext): Promise<PersonList> {
    return this.org.listPeople(auth);
  }

  @Get("current/members")
  @ApiOperation({
    summary: "当前组织的成员列表（AGI-3：仅组织管理员；待加入在前，再按加入时间倒序）",
  })
  @ApiOkResponse({ type: MemberListDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse(NOT_ADMIN)
  members(@CurrentUser() auth: OrgAuthContext): Promise<MemberList> {
    return this.org.getMembers(auth);
  }

  @Post("current/members")
  @ApiOperation({
    summary: "按邮箱添加成员（AGI-3 Q1=A）：未注册邮箱也允许，对方登录后成为正式成员",
  })
  @ApiCreatedResponse({ type: MemberEnvelopeDto, description: "新加入的待加入行" })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse(NOT_ADMIN)
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: "邮箱格式不正确" })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: `ALREADY_MEMBER：${ALREADY_MEMBER_MESSAGE}（只按本组织判断）`,
  })
  addMember(
    @CurrentUser() auth: OrgAuthContext,
    @Body() dto: AddMemberDto,
  ): Promise<MemberEnvelope> {
    return this.org.addMember(auth, dto.email);
  }

  @Patch("current/members/:id")
  @ApiOperation({
    summary: "改角色（AGI-3 Q3=A）：成员行「设为组织管理员」，管理员行「设为成员」；待加入行也可改",
  })
  @ApiOkResponse({ type: MemberEnvelopeDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse(NOT_ADMIN)
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: "成员行不在当前组织" })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: `LAST_ADMIN：${LAST_ADMIN_MESSAGE}`,
  })
  updateRole(
    @CurrentUser() auth: OrgAuthContext,
    @Param() params: MemberParamsDto,
    @Body() dto: UpdateMemberRoleDto,
  ): Promise<MemberEnvelope> {
    return this.org.updateMemberRole(auth, params.id, dto.role);
  }

  @Delete("current/members/:id")
  @HttpCode(204)
  @ApiOperation({
    summary: "移除成员或待加入记录（AGI-3 Q5=A）：同一事务删掉对方在本组织的会话；空间内数据保留",
  })
  @ApiNoContentResponse({ description: "已移除" })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse(NOT_ADMIN)
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: "成员行不在当前组织" })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: `CANNOT_REMOVE_SELF：${CANNOT_REMOVE_SELF_MESSAGE}`,
  })
  remove(@CurrentUser() auth: OrgAuthContext, @Param() params: MemberParamsDto): Promise<void> {
    return this.org.removeMember(auth, params.id);
  }

  @Patch("current")
  @ApiOperation({ summary: "改组织名（仅组织管理员；去首尾空白；允许重名、不合并）" })
  @ApiOkResponse({ type: OrganizationDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse(NOT_ADMIN)
  @ApiBadRequestResponse(BAD_NAME)
  rename(
    @CurrentUser() auth: OrgAuthContext,
    @Body() dto: RenameOrganizationDto,
  ): Promise<NamedEntity<"org">> {
    return this.org.renameOrganization(auth, dto.name);
  }
}

@ApiTags("spaces")
@Controller("spaces")
export class SpacesController {
  constructor(private readonly org: OrgService) {}

  @Post()
  @ApiOperation({
    summary: "创建空间——0.0.1 恒拒绝",
    description: `${SPACE_LIMIT_MESSAGE}。接口存在只为给出口径一致的拒绝；放开多空间时在这里实现。`,
  })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: "SPACE_LIMIT_REACHED：每个组织只能有一个空间",
  })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiBadRequestResponse(BAD_NAME)
  create(@CurrentUser() auth: OrgAuthContext, @Body() dto: CreateSpaceDto): Promise<never> {
    return this.org.createSpace(auth, dto.name);
  }

  @Patch(":spaceId")
  @ApiOperation({ summary: "改空间名（仅组织管理员；spaceId 为对外 id，必须属于当前组织）" })
  @ApiOkResponse({ type: SpaceSummaryDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse(NOT_ADMIN)
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: "空间不在当前组织" })
  @ApiBadRequestResponse(BAD_NAME)
  rename(
    @CurrentUser() auth: OrgAuthContext,
    @Param() params: SpaceParamsDto,
    @Body() dto: RenameSpaceDto,
  ): Promise<NamedEntity<"spc">> {
    return this.org.renameSpace(auth, params.spaceId, dto.name);
  }
}
