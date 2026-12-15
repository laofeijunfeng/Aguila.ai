declare global {
  namespace Express {
    interface Request {
      /** workspace 上下文占位：来自 X-Workspace-Id（已校验为 UUID），无则 undefined */
      workspaceId?: string;
    }
  }
}

export {};
