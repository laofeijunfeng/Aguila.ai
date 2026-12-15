import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { MemberItem, MemberRole } from "./schema";
import {
  ACTIVE_MEMBER,
  jsonError,
  jsonResponse,
  MEMBERS,
  mockRoutes,
  PENDING_MEMBER,
  SELF_MEMBER,
  shellRoutes,
  type Route,
} from "@/test/http";

const MEMBERS_PATH = "/api/organizations/current/members";
const ORG_NAME = "li.wei 的组织";
const NEW_PENDING_ID = "pdm_1aBcDeFgHiJkLm2n";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** 可变的服务端：成员列表 + 添加 / 改角色 / 移除都改同一份状态，响应形状与接口一致。 */
function makeBackend(initial: MemberItem[] = structuredClone(MEMBERS.members)) {
  const state = {
    members: initial,
    added: [] as string[],
    patched: [] as unknown[][],
    removed: [] as string[],
  };
  const memberRoute =
    (id: string): Route =>
    (init) => {
      const member = state.members.find((m) => m.id === id);
      if (!member) return jsonError(404, "NOT_FOUND", "成员不存在");
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { role: MemberRole };
        state.patched.push([id, body]);
        member.role = body.role;
        return jsonResponse(200, { member });
      }
      state.removed.push(id);
      state.members = state.members.filter((m) => m.id !== id);
      return jsonResponse(204, null);
    };
  const membersRoute: Route = (init) => {
    if (init?.method !== "POST") return jsonResponse(200, { members: state.members });
    const body = JSON.parse(String(init.body)) as { email: string };
    state.added.push(body.email);
    if (state.members.some((m) => m.email === body.email)) {
      return jsonError(409, "ALREADY_MEMBER", "这个邮箱已是组织成员");
    }
    const member: MemberItem = {
      id: NEW_PENDING_ID,
      status: "pending",
      email: body.email,
      userId: null,
      role: "member",
      createdAt: "2026-12-15T12:00:00.000Z",
      joinedAt: null,
    };
    state.members = [member, ...state.members];
    return jsonResponse(201, { member });
  };
  const routes: Record<string, Route> = shellRoutes({ [MEMBERS_PATH]: membersRoute });
  for (const id of [...initial.map((m) => m.id), NEW_PENDING_ID]) {
    routes[`${MEMBERS_PATH}/${id}`] = memberRoute(id);
  }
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

async function openSettings() {
  await screen.findAllByTestId("member-row");
}

const rowFor = (email: string) =>
  screen.getAllByTestId("member-row").find((row) => row.dataset.email === email)!;
const EMAIL_INPUT = () => screen.getByTestId("member-email-input");
const ADD_BUTTON = () => screen.getByTestId("member-add-button");

function typeEmail(email: string) {
  fireEvent.change(EMAIL_INPUT(), { target: { value: email } });
}

function submit() {
  fireEvent.submit(ADD_BUTTON().closest("form")!);
}

/** Radix DropdownMenu 由 pointerdown（主键、无修饰键）打开。 */
async function openMenu(email: string) {
  fireEvent.pointerDown(within(rowFor(email)).getByTestId("member-menu"), {
    button: 0,
    ctrlKey: false,
  });
  return screen.findByRole("menu");
}

async function openRemoveDialog(email: string) {
  const menu = await openMenu(email);
  fireEvent.click(within(menu).getByRole("menuitem", { name: "移除成员" }));
  return screen.findByRole("alertdialog");
}

describe("成员卡 · 添加成员", () => {
  it("空值时「添加」禁用；成功：输入清空并保持焦点、行内「已添加…」、新行置顶且为待加入；再输入提示消失", async () => {
    const { state, routes } = makeBackend();
    const fetchMock = renderAt("/settings/organization", routes);
    await openSettings();
    expect(ADD_BUTTON()).toBeDisabled();
    expect(screen.queryByTestId("member-add-hint")).not.toBeInTheDocument();

    typeEmail("  Zhou.Ning@Example.com ");
    expect(ADD_BUTTON()).toBeEnabled();
    submit();
    const hint = await screen.findByTestId("member-add-hint");
    expect(hint).toHaveTextContent("已添加，对方用该邮箱登录即可进入");
    expect(hint).toHaveAttribute("role", "status");
    expect(EMAIL_INPUT()).toHaveValue("");
    await waitFor(() => expect(EMAIL_INPUT()).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledWith(
      MEMBERS_PATH,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "zhou.ning@example.com" }),
      }),
    );
    const [first, ...rest] = screen.getAllByTestId("member-row");
    expect(first).toHaveAttribute("data-status", "pending");
    expect(first).toHaveAttribute("data-email", "zhou.ning@example.com");
    expect(within(first!).getByText("待加入")).toBeInTheDocument();
    expect(within(first!).getByText("—")).toBeInTheDocument();
    expect(rest.map((row) => row.dataset.email)).toEqual([
      PENDING_MEMBER.email,
      ACTIVE_MEMBER.email,
      SELF_MEMBER.email,
    ]);
    expect(state.added).toEqual(["zhou.ning@example.com"]);

    typeEmail("x");
    expect(screen.queryByTestId("member-add-hint")).not.toBeInTheDocument();
  });

  it("格式不对（输入时校验）：「添加」禁用，提示「请输入完整的邮箱地址」并关联到输入框；改对后恢复", async () => {
    const { routes } = makeBackend();
    const fetchMock = renderAt("/settings/organization", routes);
    await openSettings();
    typeEmail("wangfangexample.com");
    expect(ADD_BUTTON()).toBeDisabled();
    const error = screen.getByTestId("member-add-error");
    expect(error).toHaveTextContent("请输入完整的邮箱地址");
    expect(error).toHaveAttribute("role", "alert");
    expect(EMAIL_INPUT()).toHaveAttribute("aria-invalid", "true");
    expect(EMAIL_INPUT()).toHaveAccessibleDescription("请输入完整的邮箱地址");
    submit();
    expect(fetchMock).not.toHaveBeenCalledWith(
      MEMBERS_PATH,
      expect.objectContaining({ method: "POST" }),
    );

    typeEmail("wangfang@example.com");
    expect(ADD_BUTTON()).toBeEnabled();
    expect(screen.queryByTestId("member-add-error")).not.toBeInTheDocument();
    expect(EMAIL_INPUT()).not.toHaveAttribute("aria-invalid");
  });

  it("已是成员（409 ALREADY_MEMBER）：提示「这个邮箱已是组织成员」，输入保留，列表不新增行", async () => {
    const { routes } = makeBackend();
    renderAt("/settings/organization", routes);
    await openSettings();
    const before = screen.getAllByTestId("member-row").length;
    typeEmail(ACTIVE_MEMBER.email);
    submit();
    expect(await screen.findByTestId("member-add-error")).toHaveTextContent("这个邮箱已是组织成员");
    expect(EMAIL_INPUT()).toHaveValue(ACTIVE_MEMBER.email);
    expect(EMAIL_INPUT()).toHaveAttribute("aria-invalid", "true");
    expect(ADD_BUTTON()).toBeEnabled();
    expect(screen.getAllByTestId("member-row")).toHaveLength(before);
  });

  it("其他失败：提示「添加失败，请稍后重试」，输入保留可重试", async () => {
    const { routes } = makeBackend();
    routes[MEMBERS_PATH] = (init) =>
      init?.method === "POST"
        ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
        : jsonResponse(200, MEMBERS);
    renderAt("/settings/organization", routes);
    await openSettings();
    typeEmail("zhaolei@example.com");
    submit();
    expect(await screen.findByTestId("member-add-error")).toHaveTextContent("添加失败，请稍后重试");
    expect(EMAIL_INPUT()).toHaveValue("zhaolei@example.com");
    expect(ADD_BUTTON()).toBeEnabled();
  });

  it("提交中：按钮「添加中…」、输入与按钮禁用；结束后恢复", async () => {
    const { routes } = makeBackend();
    const pending = deferred<Response>();
    let posts = 0;
    routes[MEMBERS_PATH] = (init) => {
      if (init?.method !== "POST") return jsonResponse(200, MEMBERS);
      posts += 1;
      return posts === 1 ? pending.promise : jsonResponse(200, MEMBERS);
    };
    renderAt("/settings/organization", routes);
    await openSettings();
    typeEmail("zhaolei@example.com");
    submit();
    expect(await screen.findByRole("button", { name: "添加中…" })).toBeDisabled();
    expect(EMAIL_INPUT()).toBeDisabled();
    await act(async () => {
      pending.resolve(
        jsonResponse(201, {
          member: { ...PENDING_MEMBER, id: NEW_PENDING_ID, email: "zhaolei@example.com" },
        }),
      );
    });
    await screen.findByTestId("member-add-hint");
    // 输入已清空：空值时「添加」照常禁用，但输入框恢复可用、按钮文案回到「添加」
    expect(EMAIL_INPUT()).toBeEnabled();
    expect(screen.getByRole("button", { name: "添加" })).toBeDisabled();
  });
});

describe("成员卡 · 行操作", () => {
  it("成员行「⋯」：设为组织管理员 / 移除成员；改角色成功 → 角色即时更新 + 行内「已更新」", async () => {
    const { state, routes } = makeBackend();
    const fetchMock = renderAt("/settings/organization", routes);
    await openSettings();
    expect(
      screen.getByRole("button", { name: `${ACTIVE_MEMBER.email} 的更多操作` }),
    ).toBeInTheDocument();
    const menu = await openMenu(ACTIVE_MEMBER.email);
    expect(within(menu).getByRole("menuitem", { name: "设为组织管理员" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "移除成员" })).toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: "设为成员" })).not.toBeInTheDocument();

    fireEvent.click(within(menu).getByRole("menuitem", { name: "设为组织管理员" }));
    const row = rowFor(ACTIVE_MEMBER.email);
    await within(row).findByText("组织管理员");
    expect(within(row).getByTestId("role-updated")).toHaveTextContent("已更新");
    expect(fetchMock).toHaveBeenCalledWith(
      `${MEMBERS_PATH}/${ACTIVE_MEMBER.id}`,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ role: "admin" }) }),
    );
    expect(state.patched).toEqual([[ACTIVE_MEMBER.id, { role: "admin" }]]);
  });

  it("改角色失败：Toast「无法修改角色」「请稍后重试」，角色不变", async () => {
    const { routes } = makeBackend();
    routes[`${MEMBERS_PATH}/${ACTIVE_MEMBER.id}`] = () =>
      jsonError(500, "INTERNAL_ERROR", "服务暂时不可用");
    renderAt("/settings/organization", routes);
    await openSettings();
    const menu = await openMenu(ACTIVE_MEMBER.email);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "设为组织管理员" }));
    expect(await screen.findByText("无法修改角色")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试")).toBeInTheDocument();
    const row = rowFor(ACTIVE_MEMBER.email);
    expect(within(row).getByText("成员")).toBeInTheDocument();
    expect(within(row).queryByText("已更新")).not.toBeInTheDocument();
  });

  it("待加入行也有「设为组织管理员 / 移除成员」", async () => {
    const { routes } = makeBackend();
    renderAt("/settings/organization", routes);
    await openSettings();
    const menu = await openMenu(PENDING_MEMBER.email);
    expect(within(menu).getByRole("menuitem", { name: "设为组织管理员" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "移除成员" })).toBeInTheDocument();
  });

  it("两个以上管理员：管理员行「设为成员 / 移除成员」；自己那行只有「设为成员」", async () => {
    const otherAdmin: MemberItem = {
      ...ACTIVE_MEMBER,
      id: "mem_2qWsXeRdCtFvGb6y",
      email: "zhouning@example.com",
      userId: "usr_6rZjHfTgWnMaQe3u",
      role: "admin",
    };
    const { routes } = makeBackend([otherAdmin, ACTIVE_MEMBER, SELF_MEMBER]);
    renderAt("/settings/organization", routes);
    await openSettings();
    const menu = await openMenu(otherAdmin.email);
    expect(within(menu).getByRole("menuitem", { name: "设为成员" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "移除成员" })).toBeInTheDocument();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    const selfMenu = await openMenu(SELF_MEMBER.email);
    expect(within(selfMenu).getByRole("menuitem", { name: "设为成员" })).toBeInTheDocument();
    expect(within(selfMenu).queryByRole("menuitem", { name: "移除成员" })).not.toBeInTheDocument();
  });

  it("组织只剩自己一个管理员：自己那行没有「⋯」", async () => {
    const { routes } = makeBackend();
    renderAt("/settings/organization", routes);
    await openSettings();
    expect(within(rowFor(SELF_MEMBER.email)).queryByTestId("member-menu")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("member-menu")).toHaveLength(2);
  });

  it("移除确认：标题与说明文案、焦点在「取消」；取消 → 关闭且不发请求", async () => {
    const { state, routes } = makeBackend();
    const fetchMock = renderAt("/settings/organization", routes);
    await openSettings();
    const dialog = await openRemoveDialog(ACTIVE_MEMBER.email);
    expect(within(dialog).getByRole("heading", { name: "移除成员？" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(
      `移除后，${ACTIVE_MEMBER.email} 将无法再进入${ORG_NAME}。已创建的数据会保留在空间里。`,
    );
    const cancel = within(dialog).getByRole("button", { name: "取消" });
    expect(within(dialog).getByRole("button", { name: "移除" })).toBeInTheDocument();
    await waitFor(() => expect(cancel).toHaveFocus());
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(state.removed).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalledWith(
      `${MEMBERS_PATH}/${ACTIVE_MEMBER.id}`,
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(screen.getAllByTestId("member-row")).toHaveLength(3);
  });

  it("移除中：「移除中…」+ 两个按钮禁用，Esc 与点遮罩都关不掉；成功后对话框关闭、行消失、不弹提示", async () => {
    const { routes } = makeBackend();
    const pending = deferred<Response>();
    routes[`${MEMBERS_PATH}/${ACTIVE_MEMBER.id}`] = () => pending.promise;
    const fetchMock = renderAt("/settings/organization", routes);
    await openSettings();
    const dialog = await openRemoveDialog(ACTIVE_MEMBER.email);
    fireEvent.click(within(dialog).getByRole("button", { name: "移除" }));
    expect(await within(dialog).findByRole("button", { name: "移除中…" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "取消" })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await act(async () => {
      pending.resolve(jsonResponse(204, null));
    });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getAllByTestId("member-row").map((row) => row.dataset.email)).not.toContain(
      ACTIVE_MEMBER.email,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `${MEMBERS_PATH}/${ACTIVE_MEMBER.id}`,
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(screen.queryByText(/已移除|移除成功/)).not.toBeInTheDocument();
  });

  it("移除失败：关闭对话框、Toast「无法移除成员」「请稍后重试」、行保留", async () => {
    const { routes } = makeBackend();
    routes[`${MEMBERS_PATH}/${ACTIVE_MEMBER.id}`] = () =>
      jsonError(500, "INTERNAL_ERROR", "服务暂时不可用");
    renderAt("/settings/organization", routes);
    await openSettings();
    const dialog = await openRemoveDialog(ACTIVE_MEMBER.email);
    fireEvent.click(within(dialog).getByRole("button", { name: "移除" }));
    expect(await screen.findByText("无法移除成员")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getAllByTestId("member-row")).toHaveLength(3);
  });

  it("接口兜底拒绝移除自己（CANNOT_REMOVE_SELF）：Toast「无法移除」「不能移除自己。」", async () => {
    const { routes } = makeBackend();
    routes[`${MEMBERS_PATH}/${ACTIVE_MEMBER.id}`] = () =>
      jsonError(409, "CANNOT_REMOVE_SELF", "不能移除自己。");
    renderAt("/settings/organization", routes);
    await openSettings();
    const dialog = await openRemoveDialog(ACTIVE_MEMBER.email);
    fireEvent.click(within(dialog).getByRole("button", { name: "移除" }));
    expect(await screen.findByText("无法移除")).toBeInTheDocument();
    expect(screen.getByText("不能移除自己。")).toBeInTheDocument();
    expect(screen.queryByText("无法移除成员")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});
