import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAt } from "@/test/render";
import {
  COMPANY_CONTACTS_PATH,
  COMPANY_ID,
  jsonError,
  jsonResponse,
  OTHER_PERSON,
  REMOVED_OWNER_COMPANY,
  SELF_PERSON,
  shellRoutes,
  STAR_COMPANY,
  type Route,
  WANG_CONTACT,
} from "@/test/http";

const COMPANY_PATH = `/api/companies/${COMPANY_ID}`;
const NEW_CONTACT_ID = "ctc_1aBcDeFgHiJkLm2n";
const EMPTY_CONTACTS = { contacts: [] };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const crumbs = () => screen.getByRole("navigation", { name: "面包屑" });
const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(`^${name}`) });
const nameHeading = (name: string) => screen.findByRole("heading", { level: 1, name });
/** 记录页有多个「已保存」位（名称 / 域名 / 负责人 / 备注各一个），只看有没有亮起。 */
const savedVisible = () =>
  screen.getAllByTestId("saved-indicator").some((el) => el.textContent === "已保存");
/** Radix Tabs 的方向键从当前聚焦的 tab 出发：先聚焦再按键，切换后断言选中态。 */
async function pressTab(name: string, key: "ArrowRight" | "ArrowLeft", selected: string) {
  const element = tab(name);
  element.focus();
  fireEvent.keyDown(element, { key });
  await waitFor(() => expect(tab(selected)).toHaveAttribute("aria-selected", "true"));
}
const main = () => within(document.getElementById("main-content")!);

describe("公司记录页", () => {
  it("头部：面包屑「客户 › 星河智造」、标题、域名外链、负责人、无待办、备注未填；标题「星河智造 · 客户 · Aguila」", async () => {
    const pending = deferred<Response>();
    const fetchMock = renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({ [COMPANY_PATH]: () => pending.promise }),
    );
    expect(await screen.findByRole("status", { name: "加载中" })).toBeInTheDocument();
    expect(within(crumbs()).getByRole("link", { name: "客户" })).toHaveAttribute(
      "href",
      "/customers",
    );
    expect(fetchMock).toHaveBeenCalledWith(COMPANY_CONTACTS_PATH, expect.anything());

    await act(async () => {
      pending.resolve(jsonResponse(200, { company: STAR_COMPANY }));
    });
    await nameHeading(STAR_COMPANY.name);
    expect(screen.queryByRole("status", { name: "加载中" })).not.toBeInTheDocument();
    expect(within(crumbs()).getByText(STAR_COMPANY.name)).toHaveAttribute("aria-current", "page");
    const domain = screen.getByRole("link", { name: STAR_COMPANY.domain });
    expect(domain).toHaveAttribute("href", "https://xinghe.example.com");
    expect(domain).toHaveAttribute("target", "_blank");
    expect(domain).toHaveAttribute("rel", "noopener noreferrer");
    expect(main().getByText(SELF_PERSON.email)).toBeInTheDocument();
    expect(main().getByText("无待办")).toBeInTheDocument();
    expect(main().getAllByText("未填")).toHaveLength(1);
    for (const label of ["编辑名称", "编辑域名", "设置负责人"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(document.title).toBe(`${STAR_COMPANY.name} · 客户 · Aguila`);
    // 默认在「联系人」tab：计数 1，表格带 sr-only caption
    expect(tab("联系人")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("1 个联系人")).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveAccessibleName(`${STAR_COMPANY.name}的联系人`);
    expect(
      within(screen.getByTestId("contact-row")).getByRole("link", { name: WANG_CONTACT.name }),
    ).toHaveAttribute("href", `/contacts/${WANG_CONTACT.id}`);
  });

  it("域名未填、负责人已移出：显示「未填」「已移出成员」，铅笔仍在", async () => {
    const removed = REMOVED_OWNER_COMPANY;
    renderAt(
      `/customers/${removed.id}`,
      shellRoutes({
        [`/api/companies/${removed.id}`]: () => jsonResponse(200, { company: removed }),
        [`/api/contacts?companyId=${removed.id}`]: () => jsonResponse(200, EMPTY_CONTACTS),
      }),
    );
    await nameHeading(removed.name);
    // 域名与备注都是「未填」
    expect(main().getAllByText("未填")).toHaveLength(2);
    expect(main().getByText("已移出成员")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "设置负责人" })).toBeInTheDocument();
  });

  it("四个 tab：← → 切换与占位文案；联系人计数只在 > 0 时显示，为 0 显示空态与第二个入口", async () => {
    renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({ [COMPANY_CONTACTS_PATH]: () => jsonResponse(200, EMPTY_CONTACTS) }),
    );
    await nameHeading(STAR_COMPANY.name);
    expect(screen.queryByLabelText(/个联系人$/)).not.toBeInTheDocument();
    expect(screen.getByText("还没有联系人")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "添加联系人" })).toHaveLength(2);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    await pressTab("联系人", "ArrowRight", "任务");
    expect(screen.getByText("还没有任务")).toBeInTheDocument();
    await pressTab("任务", "ArrowRight", "活动");
    expect(screen.getByText("暂无活动")).toBeInTheDocument();
    await pressTab("活动", "ArrowRight", "文件");
    expect(screen.getByText("暂无文件")).toBeInTheDocument();
    // 末项再往右回到第一个；往左回到末项
    await pressTab("文件", "ArrowRight", "联系人");
    await pressTab("联系人", "ArrowLeft", "文件");
  });

  it("添加联系人（公司页入口）：所属公司只读「当前公司」；成功后插入新行、计数 +1，并后台刷新公司", async () => {
    const created = { ...WANG_CONTACT, id: NEW_CONTACT_ID, name: "赵磊" };
    const fetchMock = renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({
        "/api/contacts": (init) =>
          init?.method === "POST"
            ? jsonResponse(201, { contact: created })
            : jsonResponse(500, { error: { code: "X", message: "x" } }),
      }),
    );
    await screen.findByTestId("contact-row");
    fireEvent.click(screen.getByRole("button", { name: "添加联系人" }));
    const dialog = await screen.findByRole("dialog", { name: "新建联系人" });
    expect(within(dialog).getByText("当前公司")).toBeInTheDocument();
    expect(within(dialog).getByText(STAR_COMPANY.name)).toBeInTheDocument();
    expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "姓名" }), {
      target: { value: "赵磊" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "新建联系人" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/contacts",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "赵磊", companyId: COMPANY_ID }),
      }),
    );
    // 拼音序：王芳 < 赵磊
    expect(screen.getAllByTestId("contact-row").map((row) => row.dataset.id)).toEqual([
      WANG_CONTACT.id,
      NEW_CONTACT_ID,
    ]);
    expect(screen.getByLabelText("2 个联系人")).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([path]) => path === COMPANY_PATH)).toHaveLength(2);
    await waitFor(() => expect(screen.getByRole("button", { name: "添加联系人" })).toHaveFocus());
  });

  it("改名称：铅笔 → 预填；清空报「公司名称不能为空」并禁用保存；Esc 取消；Enter 保存后就地更新、标题同步", async () => {
    const renamed = { ...STAR_COMPANY, name: "星河智造（华东）" };
    const company: Route = (init) =>
      init?.method === "PATCH"
        ? jsonResponse(200, { company: renamed })
        : jsonResponse(200, { company: STAR_COMPANY });
    const fetchMock = renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({ [COMPANY_PATH]: company }),
    );
    await nameHeading(STAR_COMPANY.name);
    fireEvent.click(screen.getByRole("button", { name: "编辑名称" }));
    const input = await screen.findByRole("textbox", { name: "名称" });
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue(STAR_COMPANY.name);

    fireEvent.change(input, { target: { value: "  " } });
    expect(screen.getByText("公司名称不能为空")).toHaveAttribute("role", "alert");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    fireEvent.keyDown(input, { key: "Escape" });
    await nameHeading(STAR_COMPANY.name);
    expect(fetchMock).not.toHaveBeenCalledWith(
      COMPANY_PATH,
      expect.objectContaining({ method: "PATCH" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "编辑名称" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "名称" }), {
      target: { value: " 星河智造（华东） " },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "名称" }), { key: "Enter" });
    await nameHeading(renamed.name);
    expect(fetchMock).toHaveBeenCalledWith(
      COMPANY_PATH,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ name: renamed.name }) }),
    );
    expect(savedVisible()).toBe(true);
    expect(document.title).toBe(`${renamed.name} · 客户 · Aguila`);
    expect(within(crumbs()).getByText(renamed.name)).toHaveAttribute("aria-current", "page");
  });

  it("改域名：格式不对就近报错不发请求；服务端 400 原话就地显示并保留输入", async () => {
    const company: Route = (init) =>
      init?.method === "PATCH"
        ? jsonError(400, "VALIDATION_ERROR", "域名格式不正确，例如 example.com")
        : jsonResponse(200, { company: STAR_COMPANY });
    const fetchMock = renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({ [COMPANY_PATH]: company }),
    );
    await nameHeading(STAR_COMPANY.name);
    fireEvent.click(screen.getByRole("button", { name: "编辑域名" }));
    const input = await screen.findByRole("textbox", { name: "域名" });
    fireEvent.change(input, { target: { value: "not a domain" } });
    expect(screen.getByText("域名格式不正确，例如 example.com")).toHaveAttribute("role", "alert");
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalledWith(
      COMPANY_PATH,
      expect.objectContaining({ method: "PATCH" }),
    );

    fireEvent.change(input, { target: { value: "ACME.com" } });
    expect(screen.queryByText("域名格式不正确，例如 example.com")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    // 服务端拒绝（替身固定回 400）：原话就地显示，仍在编辑态
    expect(await screen.findByText("域名格式不正确，例如 example.com")).toHaveAttribute(
      "role",
      "alert",
    );
    expect(screen.getByRole("textbox", { name: "域名" })).toHaveValue("ACME.com");
    expect(fetchMock).toHaveBeenCalledWith(
      COMPANY_PATH,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ domain: "ACME.com" }) }),
    );
  });

  it("备注：编辑 → Esc 取消；Ctrl + Enter 保存「保存中…」→「已保存」；失败就地提示并保留输入；值没变不发请求", async () => {
    const pending = deferred<Response>();
    let patches = 0;
    const company: Route = (init) => {
      if (init?.method !== "PATCH") return jsonResponse(200, { company: STAR_COMPANY });
      patches += 1;
      return patches === 1 ? pending.promise : jsonError(500, "INTERNAL_ERROR", "服务暂时不可用");
    };
    const fetchMock = renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({ [COMPANY_PATH]: company }),
    );
    await nameHeading(STAR_COMPANY.name);
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    const textarea = await screen.findByRole("textbox", { name: "备注" });
    expect(screen.getByText("Ctrl + Enter 保存，Esc 取消")).toBeInTheDocument();
    fireEvent.change(textarea, { target: { value: "先联系王芳" } });
    fireEvent.keyDown(textarea, { key: "Escape" });
    await screen.findByText("未填");
    expect(fetchMock).not.toHaveBeenCalledWith(
      COMPANY_PATH,
      expect.objectContaining({ method: "PATCH" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "备注" }), {
      target: { value: "先联系王芳" },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "备注" }), {
      key: "Enter",
      ctrlKey: true,
    });
    const saving = await screen.findByRole("button", { name: "保存中…" });
    expect(saving).toBeDisabled();
    expect(screen.getByRole("button", { name: "取消" })).toBeDisabled();
    await act(async () => {
      pending.resolve(jsonResponse(200, { company: { ...STAR_COMPANY, notes: "先联系王芳" } }));
    });
    await screen.findByText("先联系王芳");
    expect(savedVisible()).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      COMPANY_PATH,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ notes: "先联系王芳" }) }),
    );

    // 值没变：不发请求，直接回显示态
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    fireEvent.click(await screen.findByRole("button", { name: "保存" }));
    await screen.findByRole("button", { name: "编辑" });
    expect(patches).toBe(1);

    // 失败：就地提示、保留输入
    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "备注" }), {
      target: { value: "改一下" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("保存失败，请稍后重试")).toHaveAttribute("role", "alert");
    expect(screen.getByRole("textbox", { name: "备注" })).toHaveValue("改一下");
  });

  it("改负责人：目录加载中铅笔禁用；原位下拉选中后 PATCH ownerUserId 并就地更新 +「已保存」", async () => {
    const company: Route = (init) =>
      init?.method === "PATCH"
        ? jsonResponse(200, {
            company: { ...STAR_COMPANY, owner: { ...OTHER_PERSON, removed: false } },
          })
        : jsonResponse(200, { company: STAR_COMPANY });
    const fetchMock = renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({ [COMPANY_PATH]: company }),
    );
    await nameHeading(STAR_COMPANY.name);
    const pencil = screen.getByRole("button", { name: "设置负责人" });
    await waitFor(() => expect(pencil).toBeEnabled());
    fireEvent.click(pencil);
    // 下拉打开后 Radix 把弹层外的内容标成 aria-hidden，触发器按 data-slot 找
    await waitFor(() =>
      expect(document.querySelector('[data-slot="select-trigger"]')).not.toBeNull(),
    );
    const trigger = document.querySelector<HTMLButtonElement>('[data-slot="select-trigger"]')!;
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const listbox = await screen.findByRole("listbox");
    // 选项 = 头像首字 + 邮箱，按邮箱文字找
    const option = within(listbox)
      .getAllByRole("option")
      .find((el) => el.textContent?.includes(OTHER_PERSON.email))!;
    fireEvent.click(option);
    await waitFor(() => expect(main().getByText(OTHER_PERSON.email)).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      COMPANY_PATH,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ ownerUserId: OTHER_PERSON.id }),
      }),
    );
    expect(savedVisible()).toBe(true);
  });

  it("404 →「找不到这家公司」+「返回客户列表」，标题「客户 · Aguila」", async () => {
    renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({ [COMPANY_PATH]: () => jsonError(404, "NOT_FOUND", "请求的资源不存在") }),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "找不到这家公司" }),
    ).toBeInTheDocument();
    expect(screen.getByText("它不在这个空间里。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "返回客户列表" })).toBeInTheDocument();
    expect(document.title).toBe("客户 · Aguila");
  });

  it("网址里的 id 格式不对：不发请求，直接显示找不到", async () => {
    const fetchMock = renderAt("/customers/not-an-id", shellRoutes());
    expect(
      await screen.findByRole("heading", { level: 1, name: "找不到这家公司" }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/companies/not-an-id", expect.anything());
  });

  it("其他失败：「无法加载这家公司，请稍后重试」+「重试」，重试后出头部", async () => {
    let attempts = 0;
    const company: Route = () =>
      ++attempts === 1
        ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
        : jsonResponse(200, { company: STAR_COMPANY });
    renderAt(`/customers/${COMPANY_ID}`, shellRoutes({ [COMPANY_PATH]: company }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("无法加载这家公司，请稍后重试");
    fireEvent.click(within(alert).getByRole("button", { name: "重试" }));
    await nameHeading(STAR_COMPANY.name);
  });
});
