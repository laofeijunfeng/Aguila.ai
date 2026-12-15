import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Req, Res } from "@nestjs/common";
import {
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { Request, Response } from "express";
import { ApiException } from "../common/api.exception.js";
import { EnvService } from "../config/env.service.js";
import { ErrorResponseDto } from "../health/health.dto.js";
import { AllowWithoutOrganization } from "./allow-without-organization.decorator.js";
import { SESSION_COOKIE, sessionCookieOptions } from "./auth.cookies.js";
import {
  SendCodeDto,
  SendCodeResponseDto,
  SessionInfoDto,
  SwitchSpaceDto,
  VerifyCodeDto,
  VerifyResponseDto,
} from "./auth.dto.js";
import { AuthService, type VerifyResponseBody } from "./auth.service.js";
import type { OrgSessionInfo, SendCodeResult, SessionInfo } from "./auth.types.js";
import { Public } from "./public.decorator.js";
import { SessionService } from "./session.service.js";

const NO_SESSION = { type: ErrorResponseDto, description: "没有会话" };

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly env: EnvService,
  ) {}

  @Public()
  @Post("codes")
  @HttpCode(200)
  @ApiOperation({
    summary: "发送邮箱验证码（未注册与已注册邮箱的响应完全一致，不泄露注册状态）",
  })
  @ApiOkResponse({ type: SendCodeResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: "60 秒冷却或限流" })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto, description: "发信失败" })
  sendCode(@Req() request: Request, @Body() dto: SendCodeDto): Promise<SendCodeResult> {
    return this.auth.sendCode(dto.email, request.ip ?? "unknown");
  }

  @Public()
  @Post("verify")
  @HttpCode(200)
  @ApiOperation({
    summary: "校验验证码；通过即注册 / 登录并下发会话 Cookie",
    description:
      "AGI-3：邮箱被组织预添加时直接进添加它的组织（不建个人组织）；一个组织都不剩时 organization / space 为 null",
  })
  @ApiOkResponse({ type: VerifyResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async verify(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: VerifyCodeDto,
  ): Promise<VerifyResponseBody> {
    const result = await this.auth.verify(dto.email, dto.code);
    response.cookie(SESSION_COOKIE, result.token, sessionCookieOptions(this.env.nodeEnv));
    return result.body;
  }

  @AllowWithoutOrganization()
  @Get("me")
  @ApiOperation({
    summary: "当前会话（用户 / 组织 / 空间，id 为对外 id；无组织会话的组织与空间为 null）",
  })
  @ApiOkResponse({ type: SessionInfoDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  me(@Req() request: Request): SessionInfo {
    // AuthGuard 已保证这里有会话；保留分支只为类型完整，不写非空断言
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    return request.auth.info;
  }

  @AllowWithoutOrganization()
  @Put("me/space")
  @HttpCode(200)
  @ApiOperation({
    summary: "切换当前会话所在空间（AGI-3）；spaceId 为对外 id，必须是本人是成员的组织下的空间",
  })
  @ApiOkResponse({ type: SessionInfoDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiForbiddenResponse({
    type: ErrorResponseDto,
    description: "NOT_A_MEMBER：不是该空间所属组织的成员；details.organizationName 给组织名",
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: "空间不存在" })
  async switchSpace(@Req() request: Request, @Body() dto: SwitchSpaceDto): Promise<OrgSessionInfo> {
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    return this.auth.switchSpace(request.auth, dto.spaceId);
  }

  @Public()
  @Post("logout")
  @HttpCode(204)
  @ApiOperation({ summary: "退出登录：吊销会话并清 Cookie；未登录也返回 204" })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    if (request.auth) {
      await this.sessions.revoke(request.auth.token);
    }
    response.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.env.nodeEnv));
  }

  @Put("me/tips/rename-hint")
  @HttpCode(204)
  @ApiOperation({ summary: "把首次进入提示「组织名和空间名都可以修改」记为已看过（幂等）" })
  @ApiNoContentResponse({ description: "已记录" })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async seenRenameHint(@Req() request: Request): Promise<void> {
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    await this.auth.markRenameHintSeen(request.auth.userId);
  }
}
