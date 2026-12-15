import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import { describe, expect, it, vi } from "vitest";
import { SessionProvider } from "@/features/auth/SessionContext";
import { SESSION_INFO, jsonResponse, mockRoutes } from "@/test/http";
import { SettingsPage } from "./SettingsPage";

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

describe("SettingsPage", () => {
  it("显示登录邮箱；点退出 → 吊销会话、Toast「已退出登录」、回到登录页", async () => {
    const fetchMock = mockRoutes({
      "/api/auth/me": () => jsonResponse(200, SESSION_INFO),
      "/api/auth/logout": () => jsonResponse(204, null),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SessionProvider>
          <Toaster />
          <Routes>
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/login" element={<LocationProbe />} />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(SESSION_INFO.user.email)).toBeInTheDocument();
    expect(
      screen.getByText("退出后需重新用邮箱验证码登录；空间里的数据不受影响。"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "退出登录" }));
    expect(await screen.findByText("已退出登录")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/logout",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
