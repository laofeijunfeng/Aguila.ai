import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { loginViaApi, newEmail, rateLimitHeaders, waitForShell } from "./support";

// 客户档案（AGI-4）：全部走真实服务与真实 UI；每个用例一个新邮箱（新组织、空列表）。
test.use(rateLimitHeaders);

async function open(page: Page, path: string) {
  await page.goto(path);
  await waitForShell(page);
}

const companyRow = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });

/** 接口响应体在边界用 Zod 校验后再读字段。 */
const companyRefSchema = z.object({ id: z.string(), name: z.string() });
const companiesSchema = z.object({ companies: z.array(companyRefSchema) });
const contactsSchema = z.object({
  contacts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      company: z.object({ name: z.string() }).nullable(),
    }),
  ),
});

async function listCompanies(page: Page) {
  return companiesSchema.parse(await (await page.request.get("/api/companies")).json()).companies;
}

async function listContacts(page: Page) {
  return contactsSchema.parse(await (await page.request.get("/api/contacts")).json()).contacts;
}

test.describe("客户档案（AGI-4）", () => {
  test("侧栏：客户 / 联系人两个一级入口，各自为当前页", async ({ page }) => {
    await loginViaApi(page.context(), newEmail("crm-nav"));
    await open(page, "/customers");
    await expect(page.getByRole("link", { name: "客户", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByText("还没有客户，先建一家")).toBeVisible();
    await expect(page).toHaveTitle("客户 · Aguila");
    await page.getByRole("link", { name: "联系人", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "联系人" })).toBeVisible();
    await expect(page.getByRole("link", { name: "联系人", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByText("还没有联系人")).toBeVisible();
    await expect(page).toHaveTitle("联系人 · Aguila");
  });

  test("新建公司 → 列表 → 记录页 → 添加联系人 → 联系人记录页 → 面包屑回公司 → 改所属公司 → 搜索无结果 → 排序 → 接口删除被拒后刷新仍在", async ({
    page,
  }) => {
    await loginViaApi(page.context(), newEmail("crm"));

    // 新建公司：只需填名称，焦点在名称，Enter 提交
    await open(page, "/customers");
    await page.getByRole("button", { name: "新建公司" }).click();
    const dialog = page.getByRole("dialog", { name: "新建公司" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("名称", { exact: true })).toBeFocused();
    await expect(dialog.getByRole("button", { name: "新建公司" })).toBeDisabled();
    await dialog.getByLabel("名称", { exact: true }).fill("云帆物流");
    await dialog.getByLabel("域名").fill("https://ACME.com/pricing");
    await dialog.getByLabel("名称", { exact: true }).press("Enter");
    await expect(dialog).toHaveCount(0);
    const row = companyRow(page, "云帆物流");
    await expect(row).toBeVisible();
    await expect(row).toContainText("已创建");
    // 域名规范化后显示
    await expect(row).toContainText("acme.com");
    // 成功后焦点回到触发按钮
    await expect(page.getByRole("button", { name: "新建公司" })).toBeFocused();

    // 再建一家（走接口），用来验证排序与换公司
    const second = await page.request.post("/api/companies", { data: { name: "北辰咨询" } });
    expect(second.status()).toBe(201);
    await page.reload();
    const rows = page.locator('[data-testid="company-row"]');
    await expect(rows).toHaveCount(2);
    // 默认按名称拼音升序：北辰 < 云帆
    await expect(rows.nth(0)).toContainText("北辰咨询");
    await expect(page.getByRole("columnheader", { name: "名称" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    await page.getByRole("button", { name: "按名称排序" }).click();
    await expect(page.getByRole("columnheader", { name: "名称" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await expect(rows.nth(0)).toContainText("云帆物流");

    // 搜索无结果 → 清除搜索回到全量
    await page.getByRole("searchbox", { name: "搜索客户" }).fill("不存在的公司");
    await expect(page.getByText("没有匹配的客户")).toBeVisible();
    await page.getByRole("button", { name: "清除搜索" }).last().click();
    await expect(page.getByRole("searchbox", { name: "搜索客户" })).toHaveValue("");
    await expect(rows).toHaveCount(2);

    // 公司记录页
    await companyRow(page, "云帆物流").getByRole("link").click();
    await expect(page).toHaveURL(/\/customers\/cmp_[0-9A-Za-z]{16}$/);
    await expect(page.getByRole("heading", { level: 1, name: "云帆物流" })).toBeVisible();
    await expect(page).toHaveTitle("云帆物流 · 客户 · Aguila");
    const crumb = page.getByRole("navigation", { name: "面包屑" });
    await expect(crumb.getByRole("link", { name: "客户" })).toHaveAttribute("href", "/customers");
    await expect(page.getByRole("link", { name: "acme.com" })).toHaveAttribute(
      "href",
      "https://acme.com",
    );
    await expect(page.getByText("无待办")).toBeVisible();
    await expect(page.getByText("未填")).toBeVisible();
    await expect(page.getByRole("tab", { name: "联系人" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText("还没有联系人")).toBeVisible();

    // 行内改备注：Ctrl + Enter 保存
    await page.getByRole("button", { name: "编辑", exact: true }).click();
    await page.getByRole("textbox", { name: "备注" }).fill("首选联系人：王芳");
    await page.getByRole("textbox", { name: "备注" }).press("Control+Enter");
    await expect(page.getByText("首选联系人：王芳")).toBeVisible();
    // 头部每个可改属性各有一个「已保存」占位，这里只认备注块里的那一个
    await expect(
      page
        .getByText("首选联系人：王芳", { exact: true })
        .locator("xpath=following::span[@data-testid='saved-indicator'][1]"),
    ).toHaveText("已保存");

    // 添加联系人（公司页入口：所属公司只读）
    await page.getByRole("button", { name: "添加联系人" }).first().click();
    const contactDialog = page.getByRole("dialog", { name: "新建联系人" });
    await expect(contactDialog).toBeVisible();
    await expect(contactDialog.getByLabel("姓名", { exact: true })).toBeFocused();
    await expect(contactDialog.getByText("当前公司")).toBeVisible();
    await expect(contactDialog.getByText("云帆物流")).toBeVisible();
    await contactDialog.getByLabel("姓名", { exact: true }).fill("王芳");
    await contactDialog.getByLabel("邮箱").fill("wangfang@acme.com");
    await contactDialog.getByRole("button", { name: "新建联系人" }).click();
    await expect(contactDialog).toHaveCount(0);
    const contactRow = page.getByRole("row").filter({ hasText: "王芳" });
    await expect(contactRow).toBeVisible();
    await expect(page.getByRole("tab", { name: /联系人/ })).toContainText("1");

    // 联系人记录页 → 面包屑带公司
    await contactRow.getByRole("link", { name: "王芳" }).click();
    await expect(page).toHaveURL(/\/contacts\/ctc_[0-9A-Za-z]{16}$/);
    await expect(page.getByRole("heading", { level: 1, name: "王芳" })).toBeVisible();
    await expect(page).toHaveTitle("王芳 · 云帆物流 · Aguila");
    const yunfan = (await listCompanies(page)).find((c) => c.name === "云帆物流")!;
    await expect(crumb.getByRole("link", { name: "云帆物流" })).toHaveAttribute(
      "href",
      `/customers/${yunfan.id}`,
    );
    await expect(page.getByRole("link", { name: "wangfang@acme.com" })).toHaveAttribute(
      "href",
      "mailto:wangfang@acme.com",
    );
    await expect(page.getByRole("tab", { name: "活动" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("暂无活动")).toBeVisible();

    // 改所属公司：原位可搜下拉
    await page.getByRole("button", { name: "修改所属公司" }).click();
    await page.getByRole("combobox", { name: "所属公司" }).fill("北辰");
    await page.getByRole("option", { name: /北辰咨询/ }).click();
    await expect(crumb.getByRole("link", { name: "北辰咨询" })).toBeVisible();
    await expect(page).toHaveTitle("王芳 · 北辰咨询 · Aguila");
    // 只认所属公司那一格的「已保存」
    await expect(
      page.getByRole("definition").filter({ hasText: "北辰咨询" }).getByTestId("saved-indicator"),
    ).toHaveText("已保存");

    // 面包屑回公司记录页：王芳现在挂在北辰咨询下
    await crumb.getByRole("link", { name: "北辰咨询" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "北辰咨询" })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: "王芳" })).toBeVisible();

    // 列表与记录页都没有删除入口
    await expect(page.getByRole("button", { name: /删除/ })).toHaveCount(0);

    // 接口删除被拒：405 CANNOT_DELETE，数据保留；刷新后仍在
    const beichen = (await listCompanies(page)).find((c) => c.name === "北辰咨询")!;
    const deleted = await page.request.delete(`/api/companies/${beichen.id}`);
    expect(deleted.status()).toBe(405);
    expect(await deleted.json()).toMatchObject({
      error: { code: "CANNOT_DELETE", message: "客户是核心对象，不能删除。" },
    });
    const contacts = await listContacts(page);
    expect(contacts).toHaveLength(1);
    const contactDeleted = await page.request.delete(`/api/contacts/${contacts[0]!.id}`);
    expect(contactDeleted.status()).toBe(405);
    expect(await contactDeleted.json()).toMatchObject({
      error: { code: "CANNOT_DELETE", message: "客户是核心对象，不能删除。" },
    });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "北辰咨询" })).toBeVisible();
    await expect(page.getByRole("row").filter({ hasText: "王芳" })).toBeVisible();
    await open(page, "/customers");
    await expect(page.locator('[data-testid="company-row"]')).toHaveCount(2);
    await open(page, "/contacts");
    await expect(page.getByRole("row").filter({ hasText: "王芳" })).toBeVisible();
  });

  // 回归：对话框里的可搜下拉渲染在 body 级弹层里，而模态对话框会给 body 加 pointer-events: none，
  // 修复前选项看得见但点不到（点击落到对话框底部）。
  test("联系人列表新建联系人：所属公司可搜下拉按域名过滤并用鼠标选中，保存后挂在这家公司下", async ({
    page,
  }) => {
    await loginViaApi(page.context(), newEmail("crm-combo"));
    for (const data of [
      { name: "星河智造", domain: "xinghe.example.com" },
      { name: "云帆物流", domain: "yunfan.example.com" },
    ]) {
      expect((await page.request.post("/api/companies", { data })).status()).toBe(201);
    }
    await open(page, "/contacts");
    await page.getByRole("button", { name: "新建联系人" }).click();
    const dialog = page.getByRole("dialog", { name: "新建联系人" });
    const combo = dialog.getByRole("combobox", { name: "所属公司" });
    await combo.click();
    await combo.fill("xinghe");
    await expect(page.getByRole("option")).toHaveCount(1);
    await expect(page.getByRole("option")).toContainText("星河智造");
    await page.getByRole("option").click();
    await expect(combo).toHaveValue("星河智造");
    await dialog.getByLabel("姓名", { exact: true }).fill("王芳");
    await dialog.getByRole("button", { name: "新建联系人" }).click();
    await expect(dialog).toHaveCount(0);
    const contacts = await listContacts(page);
    expect(contacts.map((contact) => [contact.name, contact.company?.name])).toEqual([
      ["王芳", "星河智造"],
    ]);
  });
});
