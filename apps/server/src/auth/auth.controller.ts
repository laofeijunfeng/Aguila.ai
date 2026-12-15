import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Req, Res } from "@nestjs/common";
import {
  ApiNoContentResponse,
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
import { SESSION_COOKIE, sessionCookieOptions } from "./auth.cookies.js";
import { SendCodeDto, SendCodeResponseDto, SessionInfoDto, VerifyCodeDto } from "./auth.dto.js";
import { AuthService } from "./auth.service.js";
import type { SendCodeResult, SessionInfo } from "./auth.types.js";
import { Public } from "./public.decorator.js";
import { SessionService } from "./session.service.js";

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
  @ApiOperation({ summary: "校验验证码；通过即注册 / 登录并下发会话 Cookie" })
  @ApiOkResponse({ type: SessionInfoDto })
  async verify(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: VerifyCodeDto,
  ): Promise<SessionInfo> {
    const { token, info } = await this.auth.verify(dto.email, dto.code);
    response.cookie(SESSION_COOKIE, token, sessionCookieOptions(this.env.nodeEnv));
    return info;
  }

  @Get("me")
  @ApiOperation({ summary: "当前会话（用户 / 组织 / 空间，id 为对外 id）" })
  @ApiOkResponse({ type: SessionInfoDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  me(@Req() request: Request): SessionInfo {
    // AuthGuard 已保证这里有会话；保留分支只为类型完整，不写非空断言
    if (!request.auth) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    return request.auth.info;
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
