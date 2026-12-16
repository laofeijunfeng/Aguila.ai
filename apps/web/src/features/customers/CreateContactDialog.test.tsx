import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { comboboxInput, comboboxOptions, renderAt } from "@/test/render";
import {
  CLOUD_COMPANY,
  COMPANIES,
  COMPANY_CONTACTS_PATH,
  COMPANY_ID,
  CONTACTS,
  jsonError,
  jsonResponse,
  shellRoutes,
  STAR_COMPANY,
  type Route,
  WANG_CONTACT,
} from "@/test/http";

const CONTACTS_PATH = "/api/contacts";
const COMPANY_FIELD = "选择公司";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const nameInput = () => screen.getByRole("textbox", { name: "姓名" });
const submitButton = () => screen.getByRole("button", { name: "新建联系人" });
/** 打开下拉、输入过滤词，等列表只剩 name 这一项。 */
async function filterCompanies(text: string, name: string) {
  const input = comboboxInput(COMPANY_FIELD);
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.change(input, { target: { value: text } });
  await waitFor(() =>
    expect(comboboxOptions().map((o) => o.textContent)).toEqual([expect.stringContaining(name)]),
  );
  return comboboxOptions()[0]!;
}

async function openFromList(routes: Record<string, Route>) {
  renderAt("/contacts", shellRoutes(routes));
  await screen.findAllByTestId("contact-row");
  fireEvent.click(screen.getByRole("button", { name: "新建联系人" }));
  await screen.findByRole("dialog", { name: "新建联系人" });
  await waitFor(() => expect(comboboxInput(COMPANY_FIELD)).toBeEnabled());
}

describe("新建联系人对话框 · 列表入口", () => {
  it("字段与选填标注；名称为空时主按钮禁用；邮箱格式不对就近报错并禁用", async () => {
    await openFromList({});
    const dialog = screen.getByRole("dialog", { name: "新建联系人" });
    expect(within(dialog).getByText("只需填姓名，其余可以以后再补。")).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "邮箱选填" })).toHaveAttribute(
      "type",
      "email",
    );
    expect(within(dialog).getByRole("textbox", { name: "电话选填" })).toHaveAttribute(
      "type",
      "tel",
    );
    expect(within(dialog).getByRole("textbox", { name: "职位选填" })).toBeInTheDocument();
    expect(comboboxInput(COMPANY_FIELD)).toBeInTheDocument();
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(submitButton()).toBeDisabled();

    fireEvent.change(nameInput(), { target: { value: "王芳" } });
    expect(submitButton()).toBeEnabled();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "邮箱选填" }), {
      target: { value: "wangfangexample.com" },
    });
    expect(within(dialog).getByText("邮箱格式不正确")).toHaveAttribute("role", "alert");
    expect(submitButton()).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "邮箱选填" }), {
      target: { value: "WangFang@Example.com " },
    });
    expect(submitButton()).toBeEnabled();
  });

  it("所属公司：输入即按公司名 / 域名过滤，选中后显示公司名并可清除；没有匹配显示「没有匹配的公司」", async () => {
    await openFromList({});
    const option = await filterCompanies("云帆", CLOUD_COMPANY.name);
    expect(option).toHaveTextContent(CLOUD_COMPANY.domain);
    fireEvent.click(option);
    const combo = comboboxInput(COMPANY_FIELD);
    await waitFor(() => expect(combo).toHaveValue(CLOUD_COMPANY.name));
    fireEvent.click(document.querySelector<HTMLButtonElement>('[aria-label="清除所属公司"]')!);
    expect(combo).toHaveValue("");
    expect(document.querySelector('[aria-label="清除所属公司"]')).toBeNull();

    const byDomain = await filterCompanies("XINGHE", STAR_COMPANY.name);
    expect(byDomain).toHaveTextContent(STAR_COMPANY.name);
    fireEvent.change(combo, { target: { value: "zzz" } });
    expect(await screen.findByText("没有匹配的公司")).toBeInTheDocument();
    expect(comboboxOptions()).toHaveLength(0);
  });

  it("提交：POST 只带填了的字段（邮箱 trim + 小写，公司 id）", async () => {
    const created = { ...WANG_CONTACT, name: "吴帆" };
    const contacts: Route = (init) =>
      init?.method === "POST"
        ? jsonResponse(201, { contact: created })
        : jsonResponse(200, CONTACTS);
    await openFromList({ [CONTACTS_PATH]: contacts });
    const fetchMock = vi.mocked(fetch);
    fireEvent.change(nameInput(), { target: { value: " 吴帆 " } });
    fireEvent.change(screen.getByRole("textbox", { name: "邮箱选填" }), {
      target: { value: " Wu@Example.com " },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "职位选填" }), {
      target: { value: "采购" },
    });
    fireEvent.click(await filterCompanies("云帆", CLOUD_COMPANY.name));
    await waitFor(() => expect(comboboxInput(COMPANY_FIELD)).toHaveValue(CLOUD_COMPANY.name));
    fireEvent.click(submitButton());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      CONTACTS_PATH,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          name: "吴帆",
          email: "wu@example.com",
          jobTitle: "采购",
          companyId: CLOUD_COMPANY.id,
        }),
      }),
    );
  });

  it("失败：Toast「无法新建联系人」「请稍后重试。」，对话框保留输入可重试", async () => {
    const contacts: Route = (init) =>
      init?.method === "POST"
        ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
        : jsonResponse(200, CONTACTS);
    await openFromList({ [CONTACTS_PATH]: contacts });
    const dialog = screen.getByRole("dialog", { name: "新建联系人" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "姓名" }), {
      target: { value: "吴帆" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "新建联系人" }));
    expect(await screen.findByText("无法新建联系人")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试。")).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "姓名" })).toHaveValue("吴帆");
    expect(within(dialog).getByRole("button", { name: "新建联系人" })).toBeEnabled();
  });

  it("公司为零：下拉禁用并说明「还没有公司」", async () => {
    renderAt(
      "/contacts",
      shellRoutes({ "/api/companies": () => jsonResponse(200, { companies: [] }) }),
    );
    await screen.findAllByTestId("contact-row");
    fireEvent.click(screen.getByRole("button", { name: "新建联系人" }));
    const dialog = await screen.findByRole("dialog", { name: "新建联系人" });
    expect(await within(dialog).findByText("还没有公司")).toBeInTheDocument();
    expect(comboboxInput(COMPANY_FIELD)).toBeDisabled();
    expect(comboboxInput(COMPANY_FIELD)).toHaveAccessibleDescription("还没有公司");
  });

  it("提交中：按钮「新建中…」+ 全部禁用，Esc 关不掉", async () => {
    const pending = deferred<Response>();
    let posts = 0;
    const contacts: Route = (init) => {
      if (init?.method !== "POST") return jsonResponse(200, CONTACTS);
      posts += 1;
      return posts === 1 ? pending.promise : jsonResponse(201, { contact: WANG_CONTACT });
    };
    await openFromList({ [CONTACTS_PATH]: contacts });
    const dialog = screen.getByRole("dialog", { name: "新建联系人" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "姓名" }), {
      target: { value: "吴帆" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "新建联系人" }));
    expect(await within(dialog).findByRole("button", { name: "新建中…" })).toBeDisabled();
    expect(nameInput()).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "取消" })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await act(async () => {
      pending.resolve(jsonResponse(201, { contact: WANG_CONTACT }));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("所属公司下拉展开时按 Esc：只收起下拉，对话框和已填的姓名都保留；再按 Esc 才关对话框（审查回归）", async () => {
    await openFromList({});
    fireEvent.change(nameInput(), { target: { value: "王芳" } });
    await filterCompanies("云帆", CLOUD_COMPANY.name);
    fireEvent.keyDown(comboboxInput(COMPANY_FIELD), { key: "Escape" });
    await waitFor(() => expect(comboboxOptions()).toHaveLength(0));
    expect(screen.getByRole("dialog", { name: "新建联系人" })).toBeInTheDocument();
    expect(nameInput()).toHaveValue("王芳");

    fireEvent.keyDown(nameInput(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("公司列表加载失败：下拉禁用，字段下说明原因并可「重试」；重试成功后可以选（审查回归）", async () => {
    let attempts = 0;
    renderAt(
      "/contacts",
      shellRoutes({
        "/api/companies": () => {
          attempts += 1;
          return attempts === 1
            ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
            : jsonResponse(200, COMPANIES);
        },
      }),
    );
    await screen.findAllByTestId("contact-row");
    fireEvent.click(screen.getByRole("button", { name: "新建联系人" }));
    const dialog = await screen.findByRole("dialog", { name: "新建联系人" });
    expect(await within(dialog).findByText("无法加载客户列表，请稍后重试")).toBeInTheDocument();
    expect(comboboxInput(COMPANY_FIELD)).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "重试" }));
    await waitFor(() => expect(comboboxInput(COMPANY_FIELD)).toBeEnabled());
  });
});

describe("新建联系人对话框 · 公司页入口", () => {
  it("所属公司只读显示当前公司并标「当前公司」，不是下拉；提交带 companyId；关闭后焦点回到常驻的「添加联系人」", async () => {
    const contacts: Route = (init) =>
      init?.method === "POST"
        ? jsonResponse(201, { contact: { ...WANG_CONTACT, name: "吴帆" } })
        : jsonResponse(500, { error: { code: "X", message: "x" } });
    const fetchMock = renderAt(
      `/customers/${COMPANY_ID}`,
      shellRoutes({
        "/api/contacts": contacts,
        [COMPANY_CONTACTS_PATH]: () => jsonResponse(200, { contacts: [] }),
      }),
    );
    await screen.findByText("还没有联系人");
    fireEvent.click(screen.getAllByRole("button", { name: "添加联系人" })[1]!);
    const dialog = await screen.findByRole("dialog", { name: "新建联系人" });
    expect(document.querySelector('input[role="combobox"]')).toBeNull();
    const field = within(dialog)
      .getByText(STAR_COMPANY.name)
      .closest<HTMLElement>('[role="group"]')!;
    expect(within(field).getByText("当前公司")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "姓名" }), {
      target: { value: "吴帆" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "新建联系人" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      CONTACTS_PATH,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "吴帆", companyId: COMPANY_ID }),
      }),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "添加联系人" })).toHaveFocus());
  });
});
