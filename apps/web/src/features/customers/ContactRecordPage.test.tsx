import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { comboboxInput, comboboxOptions, renderAt } from "@/test/render";
import {
  CLOUD_COMPANY,
  COMPANY_ID,
  CONTACT_ID,
  FREE_CONTACT,
  jsonError,
  jsonResponse,
  LI_CONTACT,
  shellRoutes,
  STAR_COMPANY,
  type Route,
  WANG_CONTACT,
} from "@/test/http";

const CONTACT_PATH = `/api/contacts/${CONTACT_ID}`;
const crumbs = () => screen.getByRole("navigation", { name: "面包屑" });
const main = () => within(document.getElementById("main-content")!);
const savedVisible = () =>
  screen.getAllByTestId("saved-indicator").some((el) => el.textContent === "已保存");

/** 原位下拉里选中 name 这家公司（打开 → 过滤 → 点选项）。 */
async function pickCompany(text: string, name: string) {
  const input = comboboxInput("所属公司");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.change(input, { target: { value: text } });
  await waitFor(() =>
    expect(comboboxOptions().map((option) => option.textContent)).toEqual([
      expect.stringContaining(name),
    ]),
  );
  fireEvent.click(comboboxOptions()[0]!);
}

describe("联系人记录页", () => {
  it("面包屑「客户 › 星河智造 › 王芳」，公司项链接到公司页；标题「王芳 · 星河智造 · Aguila」；属性与单个「活动」tab", async () => {
    renderAt(`/contacts/${CONTACT_ID}`, shellRoutes());
    await screen.findByRole("heading", { level: 1, name: WANG_CONTACT.name });
    const crumb = crumbs();
    expect(within(crumb).getByRole("link", { name: "客户" })).toHaveAttribute("href", "/customers");
    expect(within(crumb).getByRole("link", { name: STAR_COMPANY.name })).toHaveAttribute(
      "href",
      `/customers/${COMPANY_ID}`,
    );
    expect(within(crumb).getByText(WANG_CONTACT.name)).toHaveAttribute("aria-current", "page");
    expect(document.title).toBe(`${WANG_CONTACT.name} · ${STAR_COMPANY.name} · Aguila`);
    // 面包屑与属性行各有一个回到公司页的链接
    expect(
      main()
        .getAllByRole("link", { name: STAR_COMPANY.name })
        .map((link) => link.getAttribute("href")),
    ).toEqual([`/customers/${COMPANY_ID}`, `/customers/${COMPANY_ID}`]);
    expect(main().getByRole("link", { name: WANG_CONTACT.email })).toHaveAttribute(
      "href",
      `mailto:${WANG_CONTACT.email}`,
    );
    expect(main().getByRole("link", { name: WANG_CONTACT.phone })).toHaveAttribute(
      "href",
      `tel:${WANG_CONTACT.phone}`,
    );
    for (const label of ["编辑姓名", "修改所属公司", "编辑职位", "编辑邮箱", "编辑电话"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    // 单个 tab 也保持 tab 语义
    expect(screen.getByRole("tab", { name: "活动" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("暂无活动");
  });

  it("无公司：面包屑只有「客户」，所属公司「—」，标题「周婷 · 联系人 · Aguila」", async () => {
    const id = FREE_CONTACT.id;
    renderAt(
      `/contacts/${id}`,
      shellRoutes({ [`/api/contacts/${id}`]: () => jsonResponse(200, { contact: FREE_CONTACT }) }),
    );
    await screen.findByRole("heading", { level: 1, name: FREE_CONTACT.name });
    const crumb = crumbs();
    expect(within(crumb).getByRole("link", { name: "客户" })).toBeInTheDocument();
    expect(within(crumb).queryByText(STAR_COMPANY.name)).not.toBeInTheDocument();
    expect(within(crumb).getByText(FREE_CONTACT.name)).toHaveAttribute("aria-current", "page");
    // 职位 / 邮箱 / 所属公司都是「—」
    expect(main().getAllByText("—").length).toBeGreaterThanOrEqual(3);
    expect(document.title).toBe(`${FREE_CONTACT.name} · 联系人 · Aguila`);
  });

  it("改所属公司：原位可搜下拉，选中后 PATCH companyId 并就地更新（面包屑、标题跟着变）+「已保存」", async () => {
    const moved = {
      ...WANG_CONTACT,
      company: { id: CLOUD_COMPANY.id, name: CLOUD_COMPANY.name, domain: CLOUD_COMPANY.domain },
    };
    const contact: Route = (init) =>
      init?.method === "PATCH"
        ? jsonResponse(200, { contact: moved })
        : jsonResponse(200, { contact: WANG_CONTACT });
    const fetchMock = renderAt(`/contacts/${CONTACT_ID}`, shellRoutes({ [CONTACT_PATH]: contact }));
    await screen.findByRole("heading", { level: 1, name: WANG_CONTACT.name });
    const pencil = screen.getByRole("button", { name: "修改所属公司" });
    await waitFor(() => expect(pencil).toBeEnabled());
    fireEvent.click(pencil);
    await waitFor(() => expect(comboboxInput("所属公司").value).toBe(STAR_COMPANY.name));
    await pickCompany("云帆", CLOUD_COMPANY.name);
    await waitFor(() =>
      expect(main().getAllByRole("link", { name: CLOUD_COMPANY.name })).toHaveLength(2),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      CONTACT_PATH,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ companyId: CLOUD_COMPANY.id }),
      }),
    );
    expect(document.title).toBe(`${WANG_CONTACT.name} · ${CLOUD_COMPANY.name} · Aguila`);
    expect(within(crumbs()).getByRole("link", { name: CLOUD_COMPANY.name })).toBeInTheDocument();
    expect(savedVisible()).toBe(true);
  });

  it("改所属公司失败：Toast「无法修改所属公司」「请稍后重试。」，回到显示态、值不变", async () => {
    const contact: Route = (init) =>
      init?.method === "PATCH"
        ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
        : jsonResponse(200, { contact: WANG_CONTACT });
    renderAt(`/contacts/${CONTACT_ID}`, shellRoutes({ [CONTACT_PATH]: contact }));
    await screen.findByRole("heading", { level: 1, name: WANG_CONTACT.name });
    const pencil = screen.getByRole("button", { name: "修改所属公司" });
    await waitFor(() => expect(pencil).toBeEnabled());
    fireEvent.click(pencil);
    await waitFor(() => expect(comboboxInput("所属公司").value).toBe(STAR_COMPANY.name));
    await pickCompany("云帆", CLOUD_COMPANY.name);
    expect(await screen.findByText("无法修改所属公司")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试。")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "修改所属公司" })).toBeInTheDocument();
    expect(document.querySelector('input[role="combobox"]')).toBeNull();
    expect(main().getAllByRole("link", { name: STAR_COMPANY.name })).toHaveLength(2);
  });

  it("行内改职位：Enter 保存 +「已保存」；清空允许；失败 Toast「无法保存修改」并保留输入；邮箱格式不对就近报错", async () => {
    let patches = 0;
    const contact: Route = (init) => {
      if (init?.method !== "PATCH") return jsonResponse(200, { contact: LI_CONTACT });
      patches += 1;
      return patches === 1
        ? jsonResponse(200, { contact: { ...LI_CONTACT, jobTitle: "副总" } })
        : jsonError(500, "INTERNAL_ERROR", "服务暂时不可用");
    };
    const fetchMock = renderAt(
      `/contacts/${LI_CONTACT.id}`,
      shellRoutes({ [`/api/contacts/${LI_CONTACT.id}`]: contact }),
    );
    await screen.findByRole("heading", { level: 1, name: LI_CONTACT.name });
    fireEvent.click(screen.getByRole("button", { name: "编辑职位" }));
    const input = await screen.findByRole("textbox", { name: "职位" });
    expect(input).toHaveValue(LI_CONTACT.jobTitle);
    fireEvent.change(input, { target: { value: "副总" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await main().findByText("副总");
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/contacts/${LI_CONTACT.id}`,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ jobTitle: "副总" }) }),
    );
    expect(savedVisible()).toBe(true);

    // 清空（允许）→ 第二次 PATCH 回 500：Toast 并保留输入
    fireEvent.click(screen.getByRole("button", { name: "编辑职位" }));
    const again = await screen.findByRole("textbox", { name: "职位" });
    fireEvent.change(again, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("无法保存修改")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试。")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "职位" })).toHaveValue("");
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/contacts/${LI_CONTACT.id}`,
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ jobTitle: "" }) }),
    );

    // 邮箱格式不对：就近报错、保存禁用、不发请求
    fireEvent.keyDown(screen.getByRole("textbox", { name: "职位" }), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "编辑邮箱" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "邮箱" }), {
      target: { value: "not-an-email" },
    });
    expect(screen.getByText("邮箱格式不正确")).toHaveAttribute("role", "alert");
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
  });

  it("404 →「找不到这个联系人」+「返回联系人列表」", async () => {
    renderAt(
      `/contacts/${CONTACT_ID}`,
      shellRoutes({ [CONTACT_PATH]: () => jsonError(404, "NOT_FOUND", "请求的资源不存在") }),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "找不到这个联系人" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "返回联系人列表" })).toBeInTheDocument();
  });
});
