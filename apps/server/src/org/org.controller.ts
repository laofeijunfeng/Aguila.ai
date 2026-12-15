import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { AuthContext } from "../auth/auth.types.js";
import { CurrentUser } from "../context/current-user.decorator.js";
import { ErrorResponseDto } from "../health/health.dto.js";
import {
  CreateSpaceDto,
  MemberListDto,
  OrganizationDto,
  OrganizationOverviewDto,
  RenameOrganizationDto,
  RenameSpaceDto,
  SpaceParamsDto,
  SpaceSummaryDto,
} from "./org.dto.js";
import { OrgService, SPACE_LIMIT_MESSAGE } from "./org.service.js";
import type { MemberList, NamedEntity, OrganizationOverview } from "./org.types.js";

const NO_SESSION = { type: ErrorResponseDto, description: "没有会话" };
const BAD_NAME = { type: ErrorResponseDto, description: "名称为空或超过 64 个字符" };
const NOT_ADMIN = { type: ErrorResponseDto, description: "不是组织管理员" };

@ApiTags("organizations")
@Controller("organizations")
export class OrganizationsController {
  constructor(private readonly org: OrgService) {}

  @Get("current")
  @ApiOperation({ summary: "当前组织概览：组织名、我的角色、空间列表（id 为对外 id）" })
  @ApiOkResponse({ type: OrganizationOverviewDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  overview(@CurrentUser() auth: AuthContext): Promise<OrganizationOverview> {
    return this.org.getOverview(auth);
  }

  @Get("current/members")
  @ApiOperation({ summary: "当前组织的成员列表（只读；0.0.1 只有创建者一行）" })
  @ApiOkResponse({ type: MemberListDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  members(@CurrentUser() auth: AuthContext): Promise<MemberList> {
    return this.org.getMembers(auth.organizationId);
  }

  @Patch("current")
  @ApiOperation({ summary: "改组织名（仅组织管理员；去首尾空白；允许重名、不合并）" })
  @ApiOkResponse({ type: OrganizationDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse(NOT_ADMIN)
  @ApiBadRequestResponse(BAD_NAME)
  rename(
    @CurrentUser() auth: AuthContext,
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
  create(@CurrentUser() auth: AuthContext, @Body() dto: CreateSpaceDto): Promise<never> {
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
    @CurrentUser() auth: AuthContext,
    @Param() params: SpaceParamsDto,
    @Body() dto: RenameSpaceDto,
  ): Promise<NamedEntity<"spc">> {
    return this.org.renameSpace(auth, params.spaceId, dto.name);
  }
}
