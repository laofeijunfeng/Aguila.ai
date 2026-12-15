import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { ApiException } from "./api.exception.js";
import { REQUEST_ID_HEADER, resolveRequestId } from "./request-id.js";

interface MappedError {
  status: number;
  message: string;
  code: string;
  details: unknown;
}

const STATUS_CODE: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: "VALIDATION_ERROR",
  [HttpStatus.UNAUTHORIZED]: "UNAUTHORIZED",
  [HttpStatus.FORBIDDEN]: "FORBIDDEN",
  [HttpStatus.NOT_FOUND]: "NOT_FOUND",
  [HttpStatus.METHOD_NOT_ALLOWED]: "METHOD_NOT_ALLOWED",
  [HttpStatus.CONFLICT]: "CONFLICT",
  [HttpStatus.TOO_MANY_REQUESTS]: "RATE_LIMITED",
  [HttpStatus.SERVICE_UNAVAILABLE]: "SERVICE_UNAVAILABLE",
};

const STATUS_MESSAGE: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: "请求参数不正确",
  [HttpStatus.UNAUTHORIZED]: "请先登录",
  [HttpStatus.FORBIDDEN]: "没有权限执行此操作",
  [HttpStatus.NOT_FOUND]: "请求的资源不存在",
  [HttpStatus.METHOD_NOT_ALLOWED]: "不支持的请求方法",
  [HttpStatus.CONFLICT]: "操作与当前状态冲突",
  [HttpStatus.TOO_MANY_REQUESTS]: "请求过于频繁，请稍后再试",
  [HttpStatus.SERVICE_UNAVAILABLE]: "服务暂时不可用，请稍后重试",
};

function mapException(exception: unknown): MappedError {
  if (exception instanceof ApiException) {
    return {
      status: exception.getStatus(),
      code: exception.code,
      message: exception.message,
      details: exception.details,
    };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    const raw = typeof body === "string" ? { message: body } : (body as Record<string, unknown>);
    const rawMessage = raw?.message;
    if (status === HttpStatus.BAD_REQUEST) {
      return {
        status,
        code: STATUS_CODE[status],
        message: STATUS_MESSAGE[status],
        details: rawMessage ?? null,
      };
    }
    const text = Array.isArray(rawMessage) ? rawMessage[0] : rawMessage;
    if (status >= 500) {
      return {
        status,
        code: "INTERNAL_ERROR",
        message: "服务暂时不可用，请稍后重试",
        details: null,
      };
    }
    return {
      status,
      code: STATUS_CODE[status] ?? "HTTP_ERROR",
      message: STATUS_MESSAGE[status] ?? (typeof text === "string" ? text : "请求失败"),
      details: null,
    };
  }
  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "服务暂时不可用，请稍后重试",
    details: null,
  };
}

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const existing = (request as { id?: unknown }).id;
    const requestId =
      typeof existing === "string"
        ? existing
        : resolveRequestId(request.headers[REQUEST_ID_HEADER]);
    const mapped = mapException(exception);

    if (mapped.status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} -> ${mapped.status} ${mapped.code}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response
      .status(mapped.status)
      .setHeader("X-Request-Id", requestId)
      .json({
        error: { code: mapped.code, message: mapped.message, requestId, details: mapped.details },
      });
  }
}
