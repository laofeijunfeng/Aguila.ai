import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import { describe, expect, it, vi } from "vitest";
import { ERROR_401, jsonResponse, mockRoutes, SESSION_INFO, VERIFY_RESULT } from "@/test/http";
import { LoginPage } from "./LoginPage";
import { SessionProvider } from "./SessionContext";

const EMAIL = "li.wei@example.com";
const SENT = { expiresInSeconds: 600, resendAfterSeconds: 60 };

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderLogin() {
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <SessionProvider>
        <Toaster />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  );
}

const error = (status: number, code: string, message: string, details?: unknown) =>
  jsonResponse(status, { error: { code, message, requestId: "req-1", details } });

/** 走到第 2 步：输邮箱、回车发码。 */
async function reachCodeStep(extra: Record<string, Parameters<typeof mockRoutes>[0][string]> = {}) {
  const fetchMock = mockRoutes({
    "/api/auth/me": () => jsonResponse(401, ERROR_401),
    "/api/auth/codes": () => jsonResponse(200, SENT),
    ...extra,
  });
  vi.stubGlobal("fetch", fetchMock);
  renderLogin();
  await screen.findByRole("heading", { level: 1, name: "登录或注册" });
  fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: EMAIL } });
  fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
  await screen.findByRole("heading", { level: 1, name: "输入验证码" });
  return fetchMock;
}

function otpInput(): HTMLElement {
  return screen.getByLabelText("验证码");
}

async function typeCode(code: string) {
  await waitFor(() => expect(otpInput().closest("[data-slot=input-otp]")).not.toBeNull());
  fireEvent.change(otpInput(), { target: { value: code } });
}

describe("LoginPage 第 1 步", () => {
  it("邮箱为空时「发送验证码」禁用；填入后可点，回车也能发", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(401, ERROR_401),
        "/api/auth/codes": () => jsonResponse(200, SENT),
      }),
    );
    renderLogin();
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    expect(screen.getByRole("button", { name: "发送验证码" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: " Li.Wei@Example.com " } });
    expect(screen.getByRole("button", { name: "发送验证码" })).toBeEnabled();
    fireEvent.submit(screen.getByRole("button", { name: "发送验证码" }).closest("form")!);
    await screen.findByRole("heading", { level: 1, name: "输入验证码" });
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/codes",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ email: EMAIL }) }),
    );
  });

  it("发信失败：留在第 1 步、邮箱保留并标红、Toast 说明、可立刻再点", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(401, ERROR_401),
        "/api/auth/codes": () =>
          calls++ === 0
            ? error(503, "EMAIL_SEND_FAILED", "验证码发送失败，请稍后重试")
            : jsonResponse(200, SENT),
      }),
    );
    renderLogin();
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: EMAIL } });
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    expect(await screen.findByText("验证码发送失败，请稍后重试")).toBeInTheDocument();
    expect(screen.getByText("邮件没有发出，请再点一次「发送验证码」。")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "登录或注册" })).toBeInTheDocument();
    expect(screen.getByLabelText("邮箱")).toHaveValue(EMAIL);
    expect(screen.getByLabelText("邮箱")).toHaveAttribute("aria-invalid", "true");
    // 焦点在 Toast 之后才回到邮箱框（异步），用 waitFor 等
    await waitFor(() => expect(screen.getByLabelText("邮箱")).toHaveFocus());
    expect(screen.getByRole("button", { name: "发送验证码" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    await screen.findByRole("heading", { level: 1, name: "输入验证码" });
  });

  it("60 秒内重复请求（接口直接 429）：Toast 请稍后再试，留在第 1 步", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(401, ERROR_401),
        "/api/auth/codes": () =>
          error(429, "RATE_LIMITED", "请稍后再试", { retryAfterSeconds: 42 }),
      }),
    );
    renderLogin();
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: EMAIL } });
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    expect(await screen.findByText("请稍后再试")).toBeInTheDocument();
    expect(screen.getByLabelText("邮箱")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("heading", { level: 1, name: "登录或注册" })).toBeInTheDocument();
  });
});

describe("LoginPage 第 2 步", () => {
  it("说明、倒计时与提示：发送后 60 秒内重发禁用，倒计时结束变「重新发送验证码」", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await reachCodeStep();
      expect(screen.getByText(/验证码已发送至/)).toHaveTextContent("10 分钟内有效");
      expect(screen.getByText(EMAIL)).toBeInTheDocument();
      expect(screen.getByText("填满 6 位后自动验证")).toBeInTheDocument();
      expect(screen.getByText("未收到邮件？")).toBeInTheDocument();
      const resend = screen.getByRole("button", { name: /重新发送/ });
      expect(resend).toHaveTextContent("重新发送（60 秒）");
      expect(resend).toBeDisabled();
      act(() => {
        vi.advanceTimersByTime(61_000);
      });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "重新发送验证码" })).toBeEnabled(),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("填满 6 位自动验证，没有提交按钮；通过后显示进入中并跳到 /", async () => {
    let meCalls = 0;
    const fetchMock = mockRoutes({
      "/api/auth/me": () => {
        meCalls += 1;
        return meCalls === 1 ? jsonResponse(401, ERROR_401) : jsonResponse(200, SESSION_INFO);
      },
      "/api/auth/codes": () => jsonResponse(200, SENT),
      "/api/auth/verify": () => jsonResponse(200, VERIFY_RESULT),
    });
    vi.stubGlobal("fetch", fetchMock);
    renderLogin();
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: EMAIL } });
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    await screen.findByRole("heading", { level: 1, name: "输入验证码" });
    expect(screen.queryByRole("button", { name: /验证并登录|提交/ })).not.toBeInTheDocument();
    await typeCode("482913");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/verify",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: EMAIL, code: "482913" }),
      }),
    );
  });

  it("上次所在的组织已不在（removedFromOrganizationName）：跳转前 Toast「你已不在「X」」一次", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(401, ERROR_401),
        "/api/auth/codes": () => jsonResponse(200, SENT),
        "/api/auth/verify": () =>
          jsonResponse(200, { ...VERIFY_RESULT, removedFromOrganizationName: "林晓的组织" }),
      }),
    );
    renderLogin();
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: EMAIL } });
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    await screen.findByRole("heading", { level: 1, name: "输入验证码" });
    await typeCode("482913");
    expect(await screen.findByText("你已不在「林晓的组织」")).toBeInTheDocument();
    expect(screen.getByText("如需重新加入，请联系该组织的管理员。")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"));
  });

  it("没有被移除的组织（removedFromOrganizationName 为 null）：不出现「你已不在」提示", async () => {
    await reachCodeStep({ "/api/auth/verify": () => jsonResponse(200, VERIFY_RESULT) });
    await typeCode("482913");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"));
    expect(screen.queryByText(/你已不在/)).not.toBeInTheDocument();
  });

  it("错误验证码：Toast「验证码不正确」、6 格清空、标红并回到第 1 格，可重试", async () => {
    let calls = 0;
    await reachCodeStep({
      "/api/auth/verify": () =>
        calls++ === 0
          ? error(400, "OTP_INCORRECT", "验证码不正确", { attemptsRemaining: 4 })
          : jsonResponse(200, VERIFY_RESULT),
    });
    await typeCode("000000");
    expect(await screen.findByText("验证码不正确")).toBeInTheDocument();
    expect(screen.getByText("请重新输入；连续输错 5 次后该验证码作废。")).toBeInTheDocument();
    await waitFor(() => expect(otpInput()).toHaveValue(""));
    expect(otpInput()).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(otpInput()).toHaveFocus());
    await typeCode("000001");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"));
  });

  it("连错 5 次：输入锁定、提示语变化、主按钮变重发；冷却结束后重发恢复输入", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await reachCodeStep({
        "/api/auth/codes": () => jsonResponse(200, SENT),
        "/api/auth/verify": () => error(400, "OTP_LOCKED", "验证码已失效，请重新获取"),
      });
      await typeCode("000000");
      expect(await screen.findByText("验证码已失效，请重新获取")).toBeInTheDocument();
      expect(screen.getByText("该验证码已失效，重新获取后恢复输入")).toBeInTheDocument();
      expect(otpInput()).toBeDisabled();
      expect(screen.queryByText("未收到邮件？")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /重新发送/ })).toHaveTextContent(
        "重新发送（60 秒）",
      );
      act(() => {
        vi.advanceTimersByTime(61_000);
      });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "重新发送验证码" })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole("button", { name: "重新发送验证码" }));
      await waitFor(() => expect(otpInput()).toBeEnabled());
      expect(screen.getByText("填满 6 位后自动验证")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("超过 10 分钟：提示「验证码已过期，请重新获取」并锁定输入", async () => {
    await reachCodeStep({
      "/api/auth/verify": () => error(400, "OTP_EXPIRED", "验证码已过期，请重新获取"),
    });
    await typeCode("123456");
    expect(await screen.findByText("验证码已过期，请重新获取")).toBeInTheDocument();
    expect(screen.getByText("超过 10 分钟有效期，重新获取后恢复输入")).toBeInTheDocument();
    expect(otpInput()).toBeDisabled();
  });

  it("验证中：输入锁定并显示「验证中…」", async () => {
    vi.stubGlobal(
      "fetch",
      mockRoutes({
        "/api/auth/me": () => jsonResponse(401, ERROR_401),
        "/api/auth/codes": () => jsonResponse(200, SENT),
        "/api/auth/verify": () => new Promise(() => {}),
      }),
    );
    renderLogin();
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    fireEvent.change(screen.getByLabelText("邮箱"), { target: { value: EMAIL } });
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    await screen.findByRole("heading", { level: 1, name: "输入验证码" });
    await typeCode("123456");
    expect(await screen.findByText("验证中…")).toBeInTheDocument();
    expect(otpInput()).toBeDisabled();
  });

  it("返回上一步 / 更换邮箱：回到第 1 步并保留邮箱", async () => {
    await reachCodeStep();
    fireEvent.click(screen.getByRole("button", { name: "更换邮箱" }));
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    expect(screen.getByLabelText("邮箱")).toHaveValue(EMAIL);
    fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
    await screen.findByRole("heading", { level: 1, name: "输入验证码" });
    fireEvent.click(screen.getByRole("button", { name: "返回上一步" }));
    await screen.findByRole("heading", { level: 1, name: "登录或注册" });
    expect(screen.getByLabelText("邮箱")).toHaveValue(EMAIL);
  });
});
