import { describe, it, expect } from "vitest";
import { RequestContextService, parseWorkspaceId } from "./request-context.service.js";

describe("parseWorkspaceId", () => {
  it("接受 UUID（大小写不敏感）", () => {
    expect(parseWorkspaceId("3F2504E0-4F89-41D3-9A0C-0305E82C3301")).toBe(
      "3F2504E0-4F89-41D3-9A0C-0305E82C3301",
    );
  });

  it("非 UUID、空值、数组取首值", () => {
    expect(parseWorkspaceId("not-a-uuid")).toBeNull();
    expect(parseWorkspaceId(undefined)).toBeNull();
    expect(parseWorkspaceId(["", "3f2504e0-4f89-41d3-9a0c-0305e82c3301"])).toBeNull();
  });
});

describe("RequestContextService", () => {
  it("run 内可见 workspaceId，run 外为 null", async () => {
    const service = new RequestContextService();
    const seen: (string | null)[] = [];
    service.run({ workspaceId: "ws-1" }, () => {
      seen.push(service.workspaceId);
      setTimeout(() => seen.push(service.workspaceId), 0);
    });
    seen.push(service.workspaceId);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual(["ws-1", null, "ws-1"]);
  });
});
