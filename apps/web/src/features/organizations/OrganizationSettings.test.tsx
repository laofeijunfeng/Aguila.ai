import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { SessionInfo } from "@/features/auth/schema";
import type { OrganizationOverview } from "@/features/organizations/schema";
import {
  jsonError,
  jsonResponse,
  mockRoutes,
  ORGANIZATIONS,
  SESSION_INFO,
  shellRoutes,
  type Route,
} from "@/test/http";

/** 可变的服务端状态：改名接口成功后 /auth/me 与概览都返回新名字，模拟真实后端。 */
function makeBackend() {
  const state = {
    session: structuredClone(SESSION_INFO) as SessionInfo,
    overview: {
      organization: { ...SESSION_INFO.organization },
      role: "admin",
      spaces: [
        {
          id: SESSION_INFO.space.id,
          name: SESSION_INFO.space.name,
          isDefault: true,
          isCurrent: true,
        },
      ],
    } as OrganizationOverview,
    spacePatches: [] as unknown[][],
    orgPatches: [] as unknown[][],
  };
  const overviewRoute: Route = (init) => {
    if (init?.method === "PATCH") {
      const body = JSON.parse(String(init.body)) as { name: string };
      state.orgPatches.push([body]);
      state.session = {
        ...state.session,
        organization: { id: SESSION_INFO.organization.id, name: body.name },
      };
      state.overview = {
        ...state.overview,
        organization: { ...state.overview.organization, name: body.name },
      };
      return jsonResponse(200, { id: SESSION_INFO.organization.id, name: body.name });
    }
    return jsonResponse(200, state.overview);
  };
  const spaceRoute: Route = (init) => {
    const body = JSON.parse(String(init?.body)) as { name: string };
    state.spacePatches.push([body]);
    state.session = { ...state.session, space: { id: SESSION_INFO.space.id, name: body.name } };
    state.overview = {
      ...state.overview,
      spaces: [{ ...state.overview.spaces[0]!, name: body.name }],
    };
    return jsonResponse(200, { id: SESSION_INFO.space.id, name: body.name });
  };
  const routes: Record<string, Route> = shellRoutes({
    "/api/auth/me": () => jsonResponse(200, state.session),
    "/api/organizations/current": overviewRoute,
    // 我加入的组织列表跟着概览走：改名后切换器菜单分组也是新名字
    "/api/organizations": () =>
      jsonResponse(200, {
        organizations: [
          {
            ...state.overview.organization,
            role: state.overview.role,
            spaces: state.overview.spaces,
          },
        ],
      }),
    [`/api/spaces/${SESSION_INFO.space.id}`]: spaceRoute,
  });
  return { state, routes };
}

function renderAt(path: string, routes: Record<string, Route>) {
  const fetchMock = mockRoutes(routes);
  vi.stubGlobal("fetch", fetchMock);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return fetchMock;
}

const SPACE_INPUT = () => document.getElementById("space-name") as HTMLInputElement | null;
const ORG_INPUT = () => document.getElementById("organization-name") as HTMLInputElement | null;
const OVERVIEW = {
  organization: SESSION_INFO.organization,
  role: "admin",
  spaces: [
    { id: SESSION_INFO.space.id, name: SESSION_INFO.space.name, isDefault: true, isCurrent: true },
  ],
};

describe("组织设置", () => {
  it("空间改名：预填全选；清空 → 保存禁用 + aria-invalid +「空间名不能为空」；Enter 保存 → 已保存；切换器与标题即时更新", async () => {
    const { state, routes } = makeBackend();
    const fetchMock = renderAt("/settings/organization", routes);
    fireEvent.click(await screen.findByRole("button", { name: "重命名" }));
    const input = SPACE_INPUT()!;
    expect(input).toHaveValue(SESSION_INFO.space.name);
    expect(input).toHaveFocus();
    // 预填旧名并全选
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, SESSION_INFO.space.name.length]);
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();

    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("空间名不能为空");
    // 空名时按 Enter 不发请求
    fireEvent.keyDown(input, { key: "Enter" });
    expect(state.spacePatches).toHaveLength(0);

    fireEvent.change(input, { target: { value: "  华东销售空间  " } });
    expect(screen.queryByText("空间名不能为空")).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("已保存")).toBeInTheDocument();
    expect(state.spacePatches).toEqual([[{ name: "华东销售空间" }]]);
    // 请求体是去首尾空白后的名字
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/spaces/${SESSION_INFO.space.id}`,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ name: "华东销售空间" }) }),
    );
    // 去首尾空白后保存；切换器、表格、标题都即时更新，不刷新页面
    expect(screen.getByTestId("switcher-space")).toHaveTextContent("华东销售空间");
    expect(screen.getByTestId("space-name")).toHaveTextContent("华东销售空间");
    expect(document.title).toBe("设置 · 华东销售空间 · Aguila");
    await waitFor(() => expect(screen.getByRole("button", { name: "重命名" })).toHaveFocus());
  });

  it("Esc 取消并恢复旧名，不发请求；失焦不保存也不取消", async () => {
    const { state, routes } = makeBackend();
    renderAt("/settings/organization", routes);
    fireEvent.click(await screen.findByRole("button", { name: "重命名" }));
    fireEvent.change(SPACE_INPUT()!, { target: { value: "改了一半" } });
    SPACE_INPUT()!.blur();
    expect(SPACE_INPUT()).toHaveValue("改了一半");
    fireEvent.keyDown(SPACE_INPUT()!, { key: "Escape" });
    expect(SPACE_INPUT()).not.toBeInTheDocument();
    expect(screen.getByTestId("space-name")).toHaveTextContent(SESSION_INFO.space.name);
    expect(state.spacePatches).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole("button", { name: "重命名" })).toHaveFocus());
  });

  it("保存失败：「保存失败，请稍后重试」+ aria-invalid，保留输入、焦点回输入框；重试成功", async () => {
    let fail = true;
    const { state, routes } = makeBackend();
    routes[`/api/spaces/${SESSION_INFO.space.id}`] = (init) => {
      if (fail) return jsonError(500, "INTERNAL_ERROR", "服务暂时不可用，请稍后重试");
      const body = JSON.parse(String(init?.body)) as { name: string };
      state.session = { ...state.session, space: { id: SESSION_INFO.space.id, name: body.name } };
      return jsonResponse(200, { id: SESSION_INFO.space.id, name: body.name });
    };
    const fetchMock = renderAt("/settings/organization", routes);
    fireEvent.click(await screen.findByRole("button", { name: "重命名" }));
    fireEvent.change(SPACE_INPUT()!, { target: { value: "华东销售空间" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    const error = await screen.findByText("保存失败，请稍后重试");
    expect(error).toHaveRole("alert");
    expect(SPACE_INPUT()).toHaveAttribute("aria-invalid", "true");
    expect(SPACE_INPUT()).toHaveValue("华东销售空间");
    expect(SPACE_INPUT()).toHaveFocus();
    // 失败时切换器与标题仍是旧名
    expect(screen.getByTestId("switcher-space")).toHaveTextContent(SESSION_INFO.space.name);

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("已保存")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/spaces/${SESSION_INFO.space.id}`,
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("服务端拒绝时显示服务端原话（403 只有组织管理员可以修改名称）", async () => {
    const { routes } = makeBackend();
    routes[`/api/spaces/${SESSION_INFO.space.id}`] = () =>
      jsonError(403, "FORBIDDEN", "只有组织管理员可以修改名称");
    renderAt("/settings/organization", routes);
    fireEvent.click(await screen.findByRole("button", { name: "重命名" }));
    fireEvent.change(SPACE_INPUT()!, { target: { value: "新名字" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("只有组织管理员可以修改名称")).toHaveRole("alert");
  });

  it("组织改名：空 → 保存禁用 +「组织名不能为空」；成功后切换器组织名更新", async () => {
    const { state, routes } = makeBackend();
    renderAt("/settings/organization", routes);
    fireEvent.click(await screen.findByRole("button", { name: "编辑" }));
    expect(ORG_INPUT()).toHaveValue(SESSION_INFO.organization.name);
    fireEvent.change(ORG_INPUT()!, { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    expect(screen.getByText("组织名不能为空")).toBeInTheDocument();
    fireEvent.change(ORG_INPUT()!, { target: { value: "林晓的销售团队" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("已保存")).toBeInTheDocument();
    expect(state.orgPatches).toEqual([[{ name: "林晓的销售团队" }]]);
    expect(screen.getByTestId("switcher-organization")).toHaveTextContent("林晓的销售团队");
    expect(screen.getByTestId("organization-name")).toHaveTextContent("林晓的销售团队");
  });

  it("成员卡：待加入行置顶（Badge「待加入」、加入时间「—」）、自己那行标「（你）」、Badge「组织管理员」、加入时间 YYYY-MM-DD；卡头有「添加成员」", async () => {
    const { routes } = makeBackend();
    renderAt("/settings/organization", routes);
    const rows = await screen.findAllByTestId("member-row");
    expect(rows.map((row) => row.getAttribute("data-status"))).toEqual([
      "pending",
      "active",
      "active",
    ]);
    const [pending, member, self] = rows;
    expect(within(pending!).getByText("待加入")).toBeInTheDocument();
    expect(within(pending!).getByText("—")).toBeInTheDocument();
    expect(within(member!).getByText("成员")).toBeInTheDocument();
    expect(within(self!).getByText("li.wei@example.com")).toBeInTheDocument();
    expect(within(self!).getByText("（你）")).toBeInTheDocument();
    expect(within(self!).getByText("组织管理员")).toBeInTheDocument();
    expect(within(self!).getByText(/^\d{4}-\d{2}-\d{2}$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加" })).toBeDisabled();
  });

  it("空间卡：名称 + Badge「默认空间」+「当前空间」+「重命名」；没有「新建空间」", async () => {
    const { routes } = makeBackend();
    renderAt("/settings/organization", routes);
    const row = await screen.findByTestId("space-row");
    expect(
      within(row).getByText("默认空间", { selector: "[data-testid=space-name]" }),
    ).toBeInTheDocument();
    expect(
      within(row).getByText("默认空间", { selector: "[data-slot=badge]" }),
    ).toBeInTheDocument();
    expect(within(row).getByText("当前空间")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /新建空间/ })).not.toBeInTheDocument();
  });

  it("非管理员（role=member）：整页「需要组织管理员」，不显示编辑入口、成员列表与「组织设置」链接", async () => {
    renderAt(
      "/settings/organization",
      shellRoutes({
        "/api/organizations/current": () => jsonResponse(200, { ...OVERVIEW, role: "member" }),
        "/api/organizations": () =>
          jsonResponse(200, {
            organizations: [{ ...ORGANIZATIONS.organizations[0]!, role: "member" }],
          }),
      }),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "需要组织管理员" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("admin-required-page")).toHaveTextContent(
      "组织设置只能由组织管理员打开。如有需要，请联系组织管理员。",
    );
    expect(screen.queryByRole("button", { name: "编辑" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重命名" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("member-row")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "组织设置" })).not.toBeInTheDocument();
    // 整页说明不带设置页的分区导航
    expect(screen.queryByRole("link", { name: "账户" })).not.toBeInTheDocument();
  });

  it("概览加载失败 → 提示 + 重试后恢复；期间不显示空态", async () => {
    let fail = true;
    renderAt(
      "/settings/organization",
      shellRoutes({
        "/api/organizations/current": () =>
          fail
            ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用，请稍后重试")
            : jsonResponse(200, OVERVIEW),
      }),
    );
    // 组织名称卡与空间卡各自提示一次
    expect(await screen.findAllByText("无法加载")).toHaveLength(2);
    expect(screen.queryByText("还没有空间")).not.toBeInTheDocument();
    fail = false;
    for (const retry of screen.getAllByRole("button", { name: "重试" })) fireEvent.click(retry);
    await waitFor(() => expect(screen.queryAllByText("无法加载")).toHaveLength(0));
    expect(await screen.findByRole("button", { name: "重命名" })).toBeInTheDocument();
  });
});
