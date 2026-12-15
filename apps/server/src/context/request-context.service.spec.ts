import { describe, it, expect } from "vitest";
import type { Pk } from "../db/public-id.js";
import { RequestContextService } from "./request-context.service.js";

describe("RequestContextService", () => {
  it("run 内可见会话派生的三个 id，run 外为 null，异步回调继承上下文", async () => {
    const service = new RequestContextService();
    const ids = { userId: 1 as Pk, organizationId: 2 as Pk, spaceId: 3 as Pk };
    const seen: { userId: number | null; spaceId: number | null }[] = [];
    service.run(ids, () => {
      seen.push({ userId: service.userId, spaceId: service.spaceId });
      setTimeout(() => seen.push({ userId: service.userId, spaceId: service.spaceId }), 0);
    });
    seen.push({ userId: service.userId, spaceId: service.spaceId });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual([
      { userId: 1, spaceId: 3 },
      { userId: null, spaceId: null },
      { userId: 1, spaceId: 3 },
    ]);
  });

  it("未登录请求的上下文三个 id 都是 null", () => {
    const service = new RequestContextService();
    service.run({ userId: null, organizationId: null, spaceId: null }, () => {
      expect(service.organizationId).toBeNull();
      expect(service.spaceId).toBeNull();
    });
  });
});
