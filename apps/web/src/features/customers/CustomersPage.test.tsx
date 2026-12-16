import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company } from "./schema";
import { renderAt } from "@/test/render";
import {
  CLOUD_COMPANY,
  COMPANY_ID,
  COMPANIES,
  jsonError,
  jsonResponse,
  NO_OWNER_COMPANY,
  REMOVED_OWNER_COMPANY,
  SELF_PERSON,
  shellRoutes,
  STAR_COMPANY,
  type Route,
} from "@/test/http";

const COMPANIES_PATH = "/api/companies";
const NEW_ID = "cmp_1aBcDeFgHiJkLm2n";
const PINYIN_ORDER = ["青禾设计", "星河智造", "远山生物", "云帆物流"];
const idsByName = Object.fromEntries(
  COMPANIES.companies.map((company) => [company.name, company.id]),
);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const rowIds = () => screen.getAllByTestId("company-row").map((row) => row.dataset.id);
const rowFor = (company: Company) =>
  screen.getAllByTestId("company-row").find((row) => row.dataset.id === company.id)!;
const searchBox = () => screen.getByRole("searchbox", { name: "搜索客户" });

afterEach(() => {
  vi.useRealTimers();
});

describe("客户列表", () => {
  it("加载中显示占位，就绪后按名称拼音升序列出四列；标题「客户 · Aguila」，侧栏「客户」为当前页", async () => {
    const pending = deferred<Response>();
    const fetchMock = renderAt(
      "/customers",
      shellRoutes({ [COMPANIES_PATH]: () => pending.promise }),
    );

    expect(await screen.findByRole("heading", { level: 1, name: "客户" })).toBeInTheDocument();
    // role=status 不从内容取名，按角色找到再比文本
    expect(screen.getByRole("status")).toHaveTextContent("加载中");
    expect(screen.queryByTestId("company-row")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建公司" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "客户" })).toHaveAttribute("aria-current", "page");
    expect(document.title).toBe("客户 · Aguila");

    await act(async () => {
      pending.resolve(jsonResponse(200, COMPANIES));
    });
    await screen.findAllByTestId("company-row");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(rowIds()).toEqual(PINYIN_ORDER.map((name) => idsByName[name]));
    expect(screen.getByRole("table")).toHaveAccessibleName("客户列表");
    for (const label of ["名称", "负责人", "下一个到期任务", "最近活动时间"]) {
      expect(screen.getByRole("columnheader", { name: label })).toBeInTheDocument();
    }
    const star = rowFor(STAR_COMPANY);
    expect(within(star).getByRole("link", { name: STAR_COMPANY.name })).toHaveAttribute(
      "href",
      `/customers/${COMPANY_ID}`,
    );
    expect(within(star).getByText(STAR_COMPANY.domain)).toBeInTheDocument();
    expect(within(star).getByText(SELF_PERSON.email)).toBeInTheDocument();
    // 「下一个到期任务」列在 next-due 返回后才显示「—」（不先闪一下）
    expect(await within(star).findByText("—")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      COMPANIES_PATH,
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("负责人：已移出成员显示「已移出成员」而不显示邮箱；没有负责人显示「—」；没有域名不渲染副文本", async () => {
    renderAt("/customers", shellRoutes());
    await screen.findAllByTestId("company-row");
    const removed = rowFor(REMOVED_OWNER_COMPANY);
    expect(within(removed).getByText("已移出成员")).toBeInTheDocument();
    expect(within(removed).queryByText("suqing@example.com")).not.toBeInTheDocument();
    // 负责人「—」与下一个到期任务「—」各一个（后者等 next-due 返回）
    await waitFor(() => expect(within(rowFor(NO_OWNER_COMPANY)).getAllByText("—")).toHaveLength(2));
    expect(
      within(rowFor(NO_OWNER_COMPANY)).queryByText(STAR_COMPANY.domain),
    ).not.toBeInTheDocument();
  });

  it("最近活动时间：7 天内显示相对时间，更早显示日期，title 是完整时间", async () => {
    // 只固定「现在」，定时器照常走（防抖依赖它）
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0, 0));
    const at = (day: number, hour: number, minute = 0) =>
      new Date(2026, 11, day, hour, minute).toISOString();
    const companies: Company[] = [
      { ...STAR_COMPANY, lastActivityAt: at(16, 9, 50) },
      { ...CLOUD_COMPANY, lastActivityAt: at(13, 10) },
      { ...REMOVED_OWNER_COMPANY, lastActivityAt: at(9, 10) },
      { ...NO_OWNER_COMPANY, lastActivityAt: at(15, 23, 30) },
    ];
    renderAt(
      "/customers",
      shellRoutes({ [COMPANIES_PATH]: () => jsonResponse(200, { companies }) }),
    );
    await screen.findAllByTestId("company-row");
    const cell = (company: Company, text: string) => within(rowFor(company)).getByText(text);
    expect(cell(STAR_COMPANY, "10 分钟前").getAttribute("title")).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,
    );
    cell(CLOUD_COMPANY, "3 天前");
    cell(REMOVED_OWNER_COMPANY, "2026-12-09");
    cell(NO_OWNER_COMPANY, "昨天");
  });

  it("列头排序：默认名称升序；点当前列反向；点其他列按它升序；aria-sort 跟着变", async () => {
    renderAt("/customers", shellRoutes());
    await screen.findAllByTestId("company-row");
    const nameHead = screen.getByRole("columnheader", { name: "名称" });
    const ownerHead = screen.getByRole("columnheader", { name: "负责人" });
    const activityHead = screen.getByRole("columnheader", { name: "最近活动时间" });
    expect(nameHead).toHaveAttribute("aria-sort", "ascending");
    expect(ownerHead).not.toHaveAttribute("aria-sort");
    expect(activityHead).not.toHaveAttribute("aria-sort");

    fireEvent.click(screen.getByRole("button", { name: "按名称排序" }));
    expect(nameHead).toHaveAttribute("aria-sort", "descending");
    expect(rowIds()).toEqual(
      PINYIN_ORDER.slice()
        .reverse()
        .map((name) => idsByName[name]),
    );

    // 负责人按邮箱：chenmo < li.wei < suqing；没有负责人的永远最后
    fireEvent.click(screen.getByRole("button", { name: "按负责人排序" }));
    expect(ownerHead).toHaveAttribute("aria-sort", "ascending");
    expect(nameHead).not.toHaveAttribute("aria-sort");
    expect(rowIds()).toEqual([
      CLOUD_COMPANY.id,
      STAR_COMPANY.id,
      REMOVED_OWNER_COMPANY.id,
      NO_OWNER_COMPANY.id,
    ]);

    // 最近活动时间按时间数值：12-01 < 12-02 < 12-14 < 12-16
    fireEvent.click(screen.getByRole("button", { name: "按最近活动时间排序" }));
    expect(activityHead).toHaveAttribute("aria-sort", "ascending");
    expect(rowIds()).toEqual([
      REMOVED_OWNER_COMPANY.id,
      NO_OWNER_COMPANY.id,
      CLOUD_COMPANY.id,
      STAR_COMPANY.id,
    ]);
  });

  it("搜索：输入停顿后才请求，等待期间保留上一批行；无结果给「清除搜索」，点它回到全量", async () => {
    const fetchMock = renderAt(
      "/customers",
      shellRoutes({
        [`${COMPANIES_PATH}?q=${encodeURIComponent("星河")}`]: () =>
          jsonResponse(200, { companies: [] }),
      }),
    );
    await screen.findAllByTestId("company-row");
    const before = fetchMock.mock.calls.length;

    fireEvent.change(searchBox(), { target: { value: " 星河 " } });
    expect(screen.getByRole("button", { name: "清除搜索" })).toBeInTheDocument();
    // 防抖期内（250ms）：不发请求，旧行还在
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    expect(fetchMock.mock.calls).toHaveLength(before);
    expect(screen.getAllByTestId("company-row")).toHaveLength(4);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `${COMPANIES_PATH}?q=${encodeURIComponent("星河")}`,
        expect.anything(),
      ),
    );
    expect(await screen.findByText("没有匹配的客户")).toBeInTheDocument();
    expect(screen.queryByTestId("company-row")).not.toBeInTheDocument();

    // 搜索框里的叉和空态里的「清除搜索」都能清；点空态里那个
    const buttons = screen.getAllByRole("button", { name: "清除搜索" });
    fireEvent.click(buttons[1]!);
    expect(searchBox()).toHaveValue("");
    expect(screen.queryByRole("button", { name: "清除搜索" })).not.toBeInTheDocument();
    expect(await screen.findAllByTestId("company-row")).toHaveLength(4);
  });

  it("空态：页头只有标题，入口放进空态；点「新建公司」打开对话框", async () => {
    renderAt(
      "/customers",
      shellRoutes({ [COMPANIES_PATH]: () => jsonResponse(200, { companies: [] }) }),
    );
    expect(await screen.findByText("还没有客户，先建一家")).toBeInTheDocument();
    expect(screen.getByText("只需填名称，域名和负责人可以以后再补。")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "新建公司" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "新建公司" }));
    expect(await screen.findByRole("dialog", { name: "新建公司" })).toBeInTheDocument();
  });

  it("加载失败：就近提示「无法加载客户列表，请稍后重试」+「重试」；重试成功后出列表", async () => {
    let attempts = 0;
    const routes = shellRoutes({
      [COMPANIES_PATH]: () => {
        attempts += 1;
        return attempts === 1
          ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
          : jsonResponse(200, COMPANIES);
      },
    });
    renderAt("/customers", routes);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("无法加载客户列表，请稍后重试");
    expect(screen.queryByTestId("company-row")).not.toBeInTheDocument();

    fireEvent.click(within(alert).getByRole("button", { name: "重试" }));
    expect(await screen.findAllByTestId("company-row")).toHaveLength(4);
  });

  it("新建成功：对话框关闭，新行按拼音落位并标「已创建」，焦点回到「新建公司」", async () => {
    const created = { ...STAR_COMPANY, id: NEW_ID, name: "北辰咨询", domain: "" };
    const companies: Route = (init) =>
      init?.method === "POST"
        ? jsonResponse(201, { company: created })
        : jsonResponse(200, COMPANIES);
    const fetchMock = renderAt("/customers", shellRoutes({ [COMPANIES_PATH]: companies }));
    await screen.findAllByTestId("company-row");
    const trigger = screen.getByRole("button", { name: "新建公司" });
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "新建公司" });
    const nameInput = within(dialog).getByRole("textbox", { name: "名称" });
    await waitFor(() => expect(nameInput).toHaveFocus());
    fireEvent.change(nameInput, { target: { value: " 北辰咨询 " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "新建公司" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      COMPANIES_PATH,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "北辰咨询", ownerUserId: SELF_PERSON.id }),
      }),
    );
    // 拼音序：北辰 < 青禾 < 星河 < 远山 < 云帆
    const rows = screen.getAllByTestId("company-row");
    expect(rows[0]).toHaveAttribute("data-id", NEW_ID);
    expect(within(rows[0]!).getByText("已创建")).toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("列表加载失败时新建：成功后错误提示让位，新行显示出来并标「已创建」（审查回归）", async () => {
    const created = { ...STAR_COMPANY, id: NEW_ID, name: "北辰咨询", domain: "" };
    const companies: Route = (init) =>
      init?.method === "POST"
        ? jsonResponse(201, { company: created })
        : jsonError(500, "INTERNAL_ERROR", "服务暂时不可用");
    renderAt("/customers", shellRoutes({ [COMPANIES_PATH]: companies }));
    expect(await screen.findByRole("alert")).toHaveTextContent("无法加载客户列表，请稍后重试");

    fireEvent.click(screen.getByRole("button", { name: "新建公司" }));
    const dialog = await screen.findByRole("dialog", { name: "新建公司" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "名称" }), {
      target: { value: "北辰咨询" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "新建公司" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("company-row")).toHaveLength(1);
    expect(screen.getByText("已创建")).toBeInTheDocument();
  });
});
