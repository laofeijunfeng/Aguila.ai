import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAt } from "@/test/render";
import {
  CLOUD_COMPANY,
  COMPANIES,
  jsonError,
  jsonResponse,
  SELF_PERSON,
  shellRoutes,
  STAR_COMPANY,
  type Route,
} from "@/test/http";

const COMPANIES_PATH = "/api/companies";
const DUPLICATES_PATH = `${COMPANIES_PATH}/duplicates`;
const NO_DUPLICATES = () => jsonResponse(200, { byName: [], byDomain: [] });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const nameInput = () => screen.getByRole("textbox", { name: "名称" });
const domainInput = () => screen.getByRole("textbox", { name: "域名选填" });
const submitButton = () => screen.getByRole("button", { name: "新建公司" });

/** 打开对话框（列表非空时页头只有一个「新建公司」）。 */
async function openDialog(routes: Record<string, Route>) {
  renderAt("/customers", shellRoutes({ [DUPLICATES_PATH]: NO_DUPLICATES, ...routes }));
  await screen.findAllByTestId("company-row");
  const trigger = screen.getByRole("button", { name: "新建公司" });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "新建公司" });
  return { dialog, trigger };
}

describe("新建公司对话框", () => {
  it("打开：焦点在名称，说明文案、四个字段、负责人预填当前用户并标「（你）」；名称为空时主按钮禁用", async () => {
    const { dialog } = await openDialog({});
    expect(within(dialog).getByText("只需填名称，其余可以以后再补。")).toBeInTheDocument();
    expect(within(dialog).getByText("显示在列表里，用来区分同名公司。")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "关闭" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "取消" })).toBeInTheDocument();
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(submitButton()).toBeDisabled();
    expect(nameInput()).toHaveAttribute("placeholder", "公司名称");
    const owner = within(dialog).getByRole("combobox", { name: "负责人默认是你，可改" });
    expect(owner).toHaveTextContent(SELF_PERSON.email);
    expect(owner).toHaveTextContent("（你）");
    expect(owner).toBeEnabled();

    fireEvent.change(nameInput(), { target: { value: "星河智造" } });
    expect(submitButton()).toBeEnabled();
  });

  it("成员目录加载失败：负责人下拉禁用，仍显示预填值", async () => {
    const { dialog } = await openDialog({
      "/api/organizations/current/people": () => jsonError(500, "INTERNAL_ERROR", "服务暂时不可用"),
    });
    await waitFor(() =>
      expect(within(dialog).getByRole("combobox", { name: "负责人默认是你，可改" })).toBeDisabled(),
    );
    expect(within(dialog).getByRole("combobox")).toHaveTextContent(SELF_PERSON.email);
  });

  it("输入过再清空：提示「公司名称不能为空」并关联到输入框，主按钮禁用；再输入后恢复", async () => {
    const { dialog } = await openDialog({});
    const input = nameInput();
    fireEvent.change(input, { target: { value: "   " } });
    const error = await within(dialog).findByRole("alert");
    expect(error).toHaveTextContent("公司名称不能为空");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("公司名称不能为空");
    expect(submitButton()).toBeDisabled();

    fireEvent.change(input, { target: { value: "云帆" } });
    expect(within(dialog).queryByText("公司名称不能为空")).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it("域名不合法：提示「域名格式不正确，例如 example.com」并禁用提交；备注超过 2000 字提示", async () => {
    const { dialog } = await openDialog({});
    fireEvent.change(nameInput(), { target: { value: "北辰" } });
    fireEvent.change(domainInput(), { target: { value: "not a domain" } });
    const error = await within(dialog).findByText("域名格式不正确，例如 example.com");
    expect(error).toHaveRole("alert");
    expect(domainInput()).toHaveAttribute("aria-invalid", "true");
    expect(submitButton()).toBeDisabled();

    fireEvent.change(domainInput(), { target: { value: "https://ACME.com/pricing" } });
    expect(within(dialog).queryByText("域名格式不正确，例如 example.com")).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();

    fireEvent.change(screen.getByRole("textbox", { name: "备注选填" }), {
      target: { value: "备".repeat(2001) },
    });
    expect(within(dialog).getByText("备注最多 2000 个字符")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it("同名 / 同域名只提示不拦：停顿 300ms 后查重，字段下方 Alert 列出公司，主按钮照常可用", async () => {
    const fetchMock = renderAt(
      "/customers",
      shellRoutes({
        [`${DUPLICATES_PATH}?name=${encodeURIComponent("星河智造")}&domain=acme.com`]: () =>
          jsonResponse(200, {
            byName: [STAR_COMPANY, { ...STAR_COMPANY, id: "cmp_2bVcXzLkJhGfDs6q", domain: "" }],
            byDomain: [CLOUD_COMPANY],
          }),
      }),
    );
    await screen.findAllByTestId("company-row");
    fireEvent.click(screen.getByRole("button", { name: "新建公司" }));
    const dialog = await screen.findByRole("dialog", { name: "新建公司" });
    fireEvent.change(nameInput(), { target: { value: "星河智造" } });
    fireEvent.change(domainInput(), { target: { value: "ACME.com" } });
    // 防抖期内还没有提示
    expect(within(dialog).queryByText("已有同名公司")).not.toBeInTheDocument();

    const nameAlert = await within(dialog).findByText("已有同名公司");
    expect(fetchMock).toHaveBeenCalledWith(
      `${DUPLICATES_PATH}?name=${encodeURIComponent("星河智造")}&domain=acme.com`,
      expect.anything(),
    );
    // 没有域名的公司只写名字
    expect(nameAlert.parentElement).toHaveTextContent(
      "星河智造（xinghe.example.com）、星河智造。仍然可以保存，两家都会显示。",
    );
    const domainAlert = within(dialog).getByText("已有公司使用这个域名");
    expect(domainAlert.parentElement).toHaveTextContent(
      "云帆物流（yunfan.example.com）。仍然可以保存，两家都会显示。",
    );
    expect(submitButton()).toBeEnabled();
    expect(nameInput()).not.toHaveAttribute("aria-invalid");
  });

  // jsdom 不实现输入框里按 Enter 的隐式提交（那是浏览器行为），这里直接提交表单；真实按键由 e2e 覆盖
  it("表单提交：发 POST（名称 trim、域名规范化、负责人 = 当前用户），成功后关闭并清空表单", async () => {
    const created = { ...STAR_COMPANY, name: "北辰咨询" };
    const companies: Route = (init) =>
      init?.method === "POST"
        ? jsonResponse(201, { company: created })
        : jsonResponse(200, COMPANIES);
    const fetchMock = renderAt("/customers", shellRoutes({ [COMPANIES_PATH]: companies }));
    await screen.findAllByTestId("company-row");
    const trigger = screen.getByRole("button", { name: "新建公司" });
    fireEvent.click(trigger);
    await screen.findByRole("dialog", { name: "新建公司" });
    fireEvent.change(nameInput(), { target: { value: " 北辰咨询 " } });
    fireEvent.change(domainInput(), { target: { value: "HTTPS://Beichen.example.com/x" } });
    expect(domainInput().closest("form")).not.toBeNull();
    fireEvent.submit(domainInput().closest("form")!);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      COMPANIES_PATH,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          name: "北辰咨询",
          domain: "beichen.example.com",
          ownerUserId: SELF_PERSON.id,
        }),
      }),
    );
    // 关闭后焦点回到触发按钮；再打开是空表单
    await waitFor(() => expect(trigger).toHaveFocus());
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "新建公司" });
    expect(within(dialog).getByRole("textbox", { name: "名称" })).toHaveValue("");
  });

  it("提交中：主按钮「新建中…」、输入 / 下拉 / 取消 / 关闭全部禁用，Esc 关不掉；结束后恢复", async () => {
    const pending = deferred<Response>();
    let posts = 0;
    const companies: Route = (init) => {
      if (init?.method !== "POST") return jsonResponse(200, COMPANIES);
      posts += 1;
      return posts === 1
        ? pending.promise
        : jsonResponse(500, { error: { code: "X", message: "x" } });
    };
    const { dialog } = await openDialog({ [COMPANIES_PATH]: companies });
    fireEvent.change(nameInput(), { target: { value: "北辰咨询" } });
    fireEvent.click(submitButton());

    const busy = await within(dialog).findByRole("button", { name: "新建中…" });
    expect(busy).toBeDisabled();
    expect(nameInput()).toBeDisabled();
    expect(domainInput()).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "备注选填" })).toBeDisabled();
    expect(within(dialog).getByRole("combobox")).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "取消" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "关闭" })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await act(async () => {
      pending.resolve(jsonError(500, "INTERNAL_ERROR", "服务暂时不可用"));
    });
    expect(await screen.findByText("无法新建公司")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试。")).toBeInTheDocument();
    // 失败：对话框保留、输入还在、可以重试
    expect(within(dialog).getByRole("button", { name: "新建公司" })).toBeEnabled();
    expect(nameInput()).toHaveValue("北辰咨询");
    expect(nameInput()).toBeEnabled();
  });

  it("400 的字段文案就近显示：负责人不是成员 → 负责人下 FieldError；不弹 Toast", async () => {
    const companies: Route = (init) =>
      init?.method === "POST"
        ? jsonError(400, "OWNER_NOT_MEMBER", "负责人必须是当前空间的成员")
        : jsonResponse(200, COMPANIES);
    const { dialog } = await openDialog({ [COMPANIES_PATH]: companies });
    fireEvent.change(nameInput(), { target: { value: "北辰咨询" } });
    fireEvent.click(submitButton());
    const error = await within(dialog).findByText("负责人必须是当前空间的成员");
    expect(error).toHaveAttribute("role", "alert");
    expect(screen.queryByText("无法新建公司")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("Esc 关闭：不发请求，焦点回到触发按钮", async () => {
    const fetchMock = renderAt("/customers", shellRoutes({ [DUPLICATES_PATH]: NO_DUPLICATES }));
    await screen.findAllByTestId("company-row");
    const trigger = screen.getByRole("button", { name: "新建公司" });
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "新建公司" });
    fireEvent.change(nameInput(), { target: { value: "北辰咨询" } });
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalledWith(
      COMPANIES_PATH,
      expect.objectContaining({ method: "POST" }),
    );
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
