import { HttpException, HttpStatus } from "@nestjs/common";

/** 业务异常：携带稳定的机器可读 code、中文用户可读 message 与可选 details。 */
export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly details: unknown = null,
  ) {
    super({ code, message, details }, status);
  }
}
