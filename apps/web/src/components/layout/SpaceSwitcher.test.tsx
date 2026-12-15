import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import type { Mock } from "vitest";
import { describe, expect, it, vi } from "vitest";
import { SessionProvider } from "@/features/auth/SessionContext";
import { OrganizationProvider } from "@/features/organizations/OrganizationProvider";
import { SpaceSwitcher } from "@/components/layout/SpaceSwitcher";
import type { SessionInfo } from "@/features/auth/schema";
import {
  jsonResponse,
  mockRoutes,
  ORGANIZATION_OVERVIEW,
  OTHER_ORGANIZATION,
  SESSION_INFO,
  shellRoutes,
  type Route as MockRoute,
} from "@/test/http";

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderSwitcher(
  path = "/",
  sessionInfo: SessionInfo = SESSION_INFO,
  overrides: Record<string, MockRoute> = {},
) {
  const fetchMock = mockRoutes(
    shellRoutes({ "/api/auth/me": () => jsonResponse(200, sessionInfo), ...overrides }),
  );
  vi.stubGlobal("fetch", fetchMock);
  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <OrganizationProvider>
          <SidebarProvider>
            <Toaster />
            <SpaceSwitcher />
            <Routes>
              <Route path="*" element={<LocationProbe />} />
            </Routes>
          </SidebarProvider>
        </OrganizationProvider>
      </SessionProvider>
    </MemoryRouter>,
  );
  return fetchMock;
}

/** 等概览与组织列表都回来（之前菜单里是会话里的那一个分组）。 */
function overviewLoaded(fetchMock: Mock<typeof fetch>) {
  return waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/organizations/current",
      expect.objectContaining({ method: "GET" }),
    ),
  );
}

/** Radix DropdownMenu 由 pointerdown（主键、无修饰键）打开。 */
async function openMenu() {
  fireEvent.pointerDown(screen.getByTestId("space-switcher"), { button: 0, ctrlKey: false });
  return screen.findByRole("menu");
}

/** 我加入的两个组织：先加的是华东销售团队（成员），当前在 li.wei 的组织（管理员）。 */
const TWO_ORGANIZATIONS = {
  organizations: [
    OTHER_ORGANIZATION,
    {
      id: SESSION_INFO.organization.id,
      name: SESSION_INFO.organization.name,
      role: "admin",
      spaces: [
        {
          id: SESSION_INFO.space.id,
          name: SESSION_INFO.space.name,
          isDefault: true,
          isCurrent: true,
        },
      ],
    },
  ],
};

describe("SpaceSwitcher", () => {
  it("触发器显示组织名小字 + 空间名；点开：组织名标签、当前空间 aria-checked、组织设置；没有「新建空间」", async () => {
    const fetchMock = renderSwitcher();
    // 会话加载前切换器不渲染；等它出现
    expect(await screen.findByTestId("switcher-organization")).toHaveTextContent(
      SESSION_INFO.organization.name,
    );
    expect(screen.getByTestId("switcher-space")).toHaveTextContent(SESSION_INFO.space.name);
    const trigger = screen.getByTestId("space-switcher");
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await overviewLoaded(fetchMock);

    await openMenu();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("switcher-org-label")).toHaveLength(1);
    expect(screen.getByTestId("switcher-org-label")).toHaveTextContent(
      SESSION_INFO.organization.name,
    );
    expect(screen.getByRole("menuitemradio", { name: SESSION_INFO.space.name })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.queryByText("新建空间")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: /组织设置/ }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/settings/organization"),
    );
  });

  it("Esc 关闭菜单并回到触发器", async () => {
    const fetchMock = renderSwitcher();
    const trigger = await screen.findByTestId("space-switcher");
    await overviewLoaded(fetchMock);
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    await screen.findByRole("menu");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("属于两个组织：菜单按组织分组（小标题 + 各自的空间），当前项 aria-checked；点当前空间只关菜单，选别的空间走 /spaces/:id", async () => {
    const fetchMock = renderSwitcher("/", SESSION_INFO, {
      "/api/organizations": () => jsonResponse(200, TWO_ORGANIZATIONS),
    });
    await overviewLoaded(fetchMock);

    // 点当前空间：只关菜单，不跳转
    let menu = await openMenu();
    fireEvent.click(within(menu).getAllByRole("menuitemradio")[1]!);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.getByTestId("location")).toHaveTextContent("/");

    menu = await openMenu();
    const labels = within(menu).getAllByTestId("switcher-org-label");
    expect(labels.map((label) => label.textContent)).toEqual([
      OTHER_ORGANIZATION.name,
      SESSION_INFO.organization.name,
    ]);
    // 两个组织都可以叫「默认空间」，靠小标题区分
    const items = within(menu).getAllByRole("menuitemradio", { name: "默认空间" });
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute("aria-checked", "false");
    expect(items[1]).toHaveAttribute("aria-checked", "true");

    // 选另一个组织的空间 → 切换路径
    fireEvent.click(items[0]!);
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(
        `/spaces/${OTHER_ORGANIZATION.spaces[0]!.id}`,
      ),
    );
  });

  it("组织列表拉不到：菜单退回会话里的当前组织一个分组，当前空间照常可勾", async () => {
    const fetchMock = renderSwitcher("/", SESSION_INFO, {
      "/api/organizations": () => jsonResponse(500, { error: { code: "X", message: "x" } }),
    });
    await overviewLoaded(fetchMock);
    const menu = await openMenu();
    expect(within(menu).getAllByTestId("switcher-org-label")).toHaveLength(1);
    expect(
      within(menu).getByRole("menuitemradio", { name: SESSION_INFO.space.name }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("首次进入首页且未看过：切换器旁打开提示，焦点落到「去修改」；「知道了」关闭并记为已看过", async () => {
    const fetchMock = renderSwitcher("/", { ...SESSION_INFO, tips: { renameHintSeen: false } });
    const tip = await screen.findByTestId("rename-tip");
    expect(tip).toHaveTextContent("组织名和空间名都可以修改");
    expect(tip).toHaveTextContent("点这里查看空间列表，或打开组织设置改名。");
    await waitFor(() => expect(screen.getByRole("button", { name: "去修改" })).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "知道了" }));
    await waitFor(() => expect(screen.queryByTestId("rename-tip")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/me/tips/rename-hint",
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("「去修改」打开组织设置并关闭提示", async () => {
    renderSwitcher("/", { ...SESSION_INFO, tips: { renameHintSeen: false } });
    await screen.findByTestId("rename-tip");
    fireEvent.click(screen.getByRole("button", { name: "去修改" }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/settings/organization"),
    );
    expect(screen.queryByTestId("rename-tip")).not.toBeInTheDocument();
  });

  it("已看过（服务端 renameHintSeen=true）或不在首页：不出现提示", async () => {
    const seen = renderSwitcher();
    await overviewLoaded(seen);
    expect(screen.queryByTestId("rename-tip")).not.toBeInTheDocument();

    cleanup();
    const elsewhere = renderSwitcher("/settings", {
      ...SESSION_INFO,
      tips: { renameHintSeen: false },
    });
    await overviewLoaded(elsewhere);
    expect(screen.queryByTestId("rename-tip")).not.toBeInTheDocument();
  });

  it("当前组织里是成员：菜单没有「组织设置」，也不出首次提示、不记「已看过」", async () => {
    const fetchMock = renderSwitcher(
      "/",
      { ...SESSION_INFO, tips: { renameHintSeen: false } },
      {
        "/api/organizations/current": () =>
          jsonResponse(200, { ...ORGANIZATION_OVERVIEW, role: "member" }),
        "/api/organizations": () =>
          jsonResponse(200, {
            organizations: [
              {
                id: ORGANIZATION_OVERVIEW.organization.id,
                name: ORGANIZATION_OVERVIEW.organization.name,
                role: "member",
                spaces: ORGANIZATION_OVERVIEW.spaces,
              },
            ],
          }),
      },
    );
    await overviewLoaded(fetchMock);
    // 提示要等概览回来才知道角色：概览加载完仍没有，才是成员不出的效果
    const menu = await openMenu();
    expect(within(menu).getByTestId("switcher-org-label")).toHaveTextContent(
      SESSION_INFO.organization.name,
    );
    expect(within(menu).queryByRole("menuitem", { name: /组织设置/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("rename-tip")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/auth/me/tips/rename-hint", expect.anything());
  });
});
