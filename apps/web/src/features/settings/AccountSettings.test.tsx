import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import { describe, expect, it, vi } from "vitest";
import { SessionProvider } from "@/features/auth/SessionContext";
import { AccountSettings } from "@/features/settings/AccountSettings";
import { SESSION_INFO, jsonResponse, mockRoutes, shellRoutes } from "@/test/http";

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

describe("AccountSettings", () => {
  it("显示登录邮箱（只读）与「退出登录」；点退出 → 吊销会话、Toast「已退出登录」、回到登录页", async () => {
    const fetchMock = mockRoutes(
      shellRoutes({ "/api/auth/logout": () => jsonResponse(204, null) }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SessionProvider>
          <Toaster />
          <Routes>
            <Route path="/settings" element={<AccountSettings />} />
            <Route path="/login" element={<LocationProbe />} />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId("account-email")).toHaveTextContent(SESSION_INFO.user.email);
    expect(screen.getByText("你用邮箱验证码登录 Aguila。")).toBeInTheDocument();
    expect(screen.getByText("登录邮箱")).toBeInTheDocument();
    // 只读：没有编辑入口
    expect(screen.queryByRole("button", { name: /编辑|修改邮箱/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "退出登录" }));
    expect(await screen.findByText("已退出登录")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/logout",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
