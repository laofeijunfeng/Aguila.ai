import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Contact } from "./schema";
import { renderAt } from "@/test/render";
import {
  COMPANY_ID,
  CONTACTS,
  CLOUD_COMPANY,
  FREE_CONTACT,
  jsonError,
  jsonResponse,
  LI_CONTACT,
  shellRoutes,
  STAR_COMPANY,
  WANG_CONTACT,
} from "@/test/http";

const CONTACTS_PATH = "/api/contacts";
const NEW_ID = "ctc_1aBcDeFgHiJkLm2n";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** 每行第一个链接是姓名（后面可能还有公司链接、mailto）。 */
const rowNames = () =>
  screen
    .getAllByTestId("contact-row")
    .map((row) => within(row).getAllByRole("link")[0]!.textContent);
const rowFor = (contact: Contact) =>
  screen.getAllByTestId("contact-row").find((row) => row.dataset.id === contact.id)!;
const searchBox = () => screen.getByRole("searchbox", { name: "搜索联系人" });

describe("联系人列表", () => {
  it("加载占位 → 按姓名拼音升序（李强 / 王芳 / 周婷）；公司链接回公司页，邮箱是 mailto，空值「—」；标题「联系人 · Aguila」", async () => {
    const pending = deferred<Response>();
    renderAt("/contacts", shellRoutes({ [CONTACTS_PATH]: () => pending.promise }));
    expect(await screen.findByRole("heading", { level: 1, name: "联系人" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("加载中");
    expect(screen.getByRole("link", { name: "联系人" })).toHaveAttribute("aria-current", "page");
    expect(document.title).toBe("联系人 · Aguila");

    await act(async () => {
      pending.resolve(jsonResponse(200, CONTACTS));
    });
    await screen.findAllByTestId("contact-row");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(rowNames()).toEqual(["李强", "王芳", "周婷"]);
    expect(screen.getByRole("table")).toHaveAccessibleName("联系人列表");
    for (const label of ["姓名", "职位", "所属公司", "邮箱", "电话"]) {
      expect(screen.getByRole("columnheader", { name: label })).toBeInTheDocument();
    }
    const wang = rowFor(WANG_CONTACT);
    expect(within(wang).getByRole("link", { name: WANG_CONTACT.name })).toHaveAttribute(
      "href",
      `/contacts/${WANG_CONTACT.id}`,
    );
    expect(within(wang).getByRole("link", { name: STAR_COMPANY.name })).toHaveAttribute(
      "href",
      `/customers/${COMPANY_ID}`,
    );
    expect(within(wang).getByRole("link", { name: WANG_CONTACT.email })).toHaveAttribute(
      "href",
      `mailto:${WANG_CONTACT.email}`,
    );
    expect(within(wang).getByText(WANG_CONTACT.phone)).toBeInTheDocument();
    const free = rowFor(FREE_CONTACT);
    expect(within(free).queryByRole("link", { name: "星河智造" })).not.toBeInTheDocument();
    expect(within(free).getAllByText("—")).toHaveLength(4);
  });

  it("排序：默认姓名升序；所属公司按公司名升序，无公司排最后；再点反向", async () => {
    renderAt("/contacts", shellRoutes());
    await screen.findAllByTestId("contact-row");
    expect(screen.getByRole("columnheader", { name: "姓名" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );

    // 星河智造 < 云帆物流；周婷没有公司排最后
    fireEvent.click(screen.getByRole("button", { name: "按所属公司排序" }));
    expect(screen.getByRole("columnheader", { name: "所属公司" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(rowNames()).toEqual(["王芳", "李强", "周婷"]);

    fireEvent.click(screen.getByRole("button", { name: "按所属公司排序" }));
    expect(screen.getByRole("columnheader", { name: "所属公司" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(rowNames()).toEqual(["李强", "王芳", "周婷"]);
    expect(
      within(rowFor(LI_CONTACT)).getByRole("link", { name: CLOUD_COMPANY.name }),
    ).toBeInTheDocument();
  });

  it("搜索：停顿后带 q 请求；无结果「没有匹配的联系人」+「清除搜索」", async () => {
    const fetchMock = renderAt(
      "/contacts",
      shellRoutes({
        [`${CONTACTS_PATH}?q=${encodeURIComponent("李")}`]: () =>
          jsonResponse(200, { contacts: [] }),
      }),
    );
    await screen.findAllByTestId("contact-row");
    fireEvent.change(searchBox(), { target: { value: "李" } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `${CONTACTS_PATH}?q=${encodeURIComponent("李")}`,
        expect.anything(),
      ),
    );
    expect(await screen.findByText("没有匹配的联系人")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "清除搜索" })[1]!);
    expect(await screen.findAllByTestId("contact-row")).toHaveLength(3);
  });

  it("空态：页头只有标题，空态文案 + 唯一的「新建联系人」入口", async () => {
    renderAt(
      "/contacts",
      shellRoutes({ [CONTACTS_PATH]: () => jsonResponse(200, { contacts: [] }) }),
    );
    expect(await screen.findByText("还没有联系人")).toBeInTheDocument();
    expect(screen.getByText("在公司记录页里添加，或在这里直接新建。")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "新建联系人" })).toHaveLength(1);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("加载失败：就近提示 +「重试」，重试后出列表", async () => {
    let attempts = 0;
    renderAt(
      "/contacts",
      shellRoutes({
        [CONTACTS_PATH]: () =>
          ++attempts === 1
            ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
            : jsonResponse(200, CONTACTS),
      }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("无法加载联系人列表，请稍后重试");
    fireEvent.click(within(alert).getByRole("button", { name: "重试" }));
    expect(await screen.findAllByTestId("contact-row")).toHaveLength(3);
  });

  it("新建成功：对话框关闭，新行按姓名落位并标「已创建」", async () => {
    const created: Contact = { ...FREE_CONTACT, id: NEW_ID, name: "陈默" };
    const contacts = (init?: RequestInit) =>
      init?.method === "POST"
        ? jsonResponse(201, { contact: created })
        : jsonResponse(200, CONTACTS);
    const fetchMock = renderAt("/contacts", shellRoutes({ [CONTACTS_PATH]: contacts }));
    await screen.findAllByTestId("contact-row");
    fireEvent.click(screen.getByRole("button", { name: "新建联系人" }));
    const dialog = await screen.findByRole("dialog", { name: "新建联系人" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "姓名" }), {
      target: { value: "陈默" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "新建联系人" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      CONTACTS_PATH,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "陈默" }) }),
    );
    // 拼音序：陈默 < 李强 < 王芳 < 周婷
    expect(rowNames()).toEqual(["陈默", "李强", "王芳", "周婷"]);
    expect(
      within(screen.getAllByTestId("contact-row")[0]!).getByText("已创建"),
    ).toBeInTheDocument();
  });
});
