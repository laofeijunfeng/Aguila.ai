import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  loginViaApi,
  newEmail,
  nextCode,
  outboxCount,
  rateLimitHeaders,
  waitForShell,
} from "./support";

// 成员管理（AGI-3）：全部走真实服务与真实登录流程；管理员与成员各用一个浏览器上下文。
test.use(rateLimitHeaders);

interface Session {
  user: { id: string; email: string };
  organization: { id: string; name: string } | null;
  space: { id: string; name: string } | null;
  removedFromOrganizationName?: string | null;
}

async function login(context: BrowserContext, email = newEmail("mem")): Promise<Session> {
  return (await loginViaApi(context, email)) as Session;
}

const memberRow = (page: Page, email: string) =>
  page.locator(`[data-testid="member-row"][data-email="${email}"]`);

test.describe("成员管理（AGI-3）", () => {
  test("T1/T7 管理员添加未注册邮箱 → 待加入行 + 行内提示；对方登录后进入同一空间、角色成员", async ({
    page,
    browser,
  }) => {
    const adminEmail = newEmail("admin");
    const admin = await login(page.context(), adminEmail);
    const memberEmail = newEmail("member");

    await page.goto("/settings/organization");
    const input = page.getByTestId("member-email-input");
    await expect(page.getByTestId("member-add-button")).toBeDisabled();
    await input.fill(memberEmail);
    await input.press("Enter");
    await expect(page.getByTestId("member-add-hint")).toContainText(
      "已添加，对方用该邮箱登录即可进入",
    );
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
    const pending = memberRow(page, memberEmail);
    await expect(pending).toHaveAttribute("data-status", "pending");
    await expect(pending).toContainText("待加入");
    await expect(pending).toContainText("成员");
    await expect(pending).toContainText("—");
    await expect(page.locator('[data-testid="member-row"]').first()).toHaveAttribute(
      "data-email",
      memberEmail,
    );
    // 自己那行标「（你）」且角色是组织管理员
    await expect(memberRow(page, adminEmail)).toContainText("（你）");
    await expect(memberRow(page, adminEmail)).toContainText("组织管理员");

    // 对方用该邮箱登录：进入添加它的组织，角色成员
    const memberContext = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      extraHTTPHeaders: rateLimitHeaders.extraHTTPHeaders,
    });
    try {
      const member = await login(memberContext, memberEmail);
      expect(member.organization?.id).toBe(admin.organization?.id);
      expect(member.space?.id).toBe(admin.space?.id);
      const memberPage = await memberContext.newPage();
      await memberPage.goto("/");
      await waitForShell(memberPage);
      await expect(memberPage.getByTestId("switcher-organization")).toHaveText(
        admin.organization?.name ?? "",
      );
      await expect(memberPage.getByTestId("rename-tip")).toHaveCount(0);
      const overview = await (await memberContext.request.get("/api/organizations/current")).json();
      expect(overview.role).toBe("member");
      // T4：成员直达组织设置 → 整页「需要组织管理员」
      await memberPage.goto("/settings/organization");
      await expect(memberPage.getByTestId("admin-required-page")).toContainText("需要组织管理员");
      await expect(memberPage).toHaveTitle(`组织设置 · ${admin.space?.name} · Aguila`);
      await memberPage.getByRole("button", { name: "返回空间首页" }).click();
      await expect(memberPage).toHaveURL(/\/$/);
      await memberPage.getByTestId("space-switcher").click();
      await expect(memberPage.getByRole("menu")).not.toContainText("组织设置");
      await memberPage.keyboard.press("Escape");

      // 列表里对方已是正式成员
      await page.reload();
      await expect(memberRow(page, memberEmail)).toHaveAttribute("data-status", "active");
      await expect(memberRow(page, memberEmail)).not.toContainText("待加入");
    } finally {
      await memberContext.close();
    }
  });

  test("T3 重复添加 → 「这个邮箱已是组织成员」，列表不新增行；格式不对 → 禁用并提示", async ({
    page,
  }) => {
    await login(page.context(), newEmail("admin"));
    const email = newEmail("member");
    await page.goto("/settings/organization");
    const input = page.getByTestId("member-email-input");
    await input.fill("wangfang@example");
    await expect(page.getByTestId("member-add-button")).toBeDisabled();
    await expect(page.getByTestId("member-add-error")).toHaveText("请输入完整的邮箱地址");
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await input.fill(email);
    await page.getByTestId("member-add-button").click();
    await expect(page.getByTestId("member-add-hint")).toBeVisible();
    await input.fill(email);
    await page.getByTestId("member-add-button").click();
    await expect(page.getByTestId("member-add-error")).toHaveText("这个邮箱已是组织成员");
    await expect(page.locator('[data-testid="member-row"]')).toHaveCount(2);
    await expect(input).toHaveValue(email);
  });

  test("T2 成员设为组织管理员 → 行内「已更新」；对方刷新后出现「组织设置」入口", async ({
    page,
    browser,
  }) => {
    const admin = await login(page.context(), newEmail("admin"));
    const memberEmail = newEmail("member");
    await page.request.post("/api/organizations/current/members", { data: { email: memberEmail } });
    const memberContext = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      extraHTTPHeaders: rateLimitHeaders.extraHTTPHeaders,
    });
    try {
      await login(memberContext, memberEmail);
      const memberPage = await memberContext.newPage();
      await memberPage.goto("/");
      await waitForShell(memberPage);
      await memberPage.getByTestId("space-switcher").click();
      await expect(memberPage.getByRole("menu")).not.toContainText("组织设置");
      await memberPage.keyboard.press("Escape");

      await page.goto("/settings/organization");
      const row = memberRow(page, memberEmail);
      await row.getByTestId("member-menu").click();
      await page.getByRole("menuitem", { name: "设为组织管理员" }).click();
      await expect(row).toContainText("已更新");
      await expect(row).toContainText("组织管理员");

      await memberPage.reload();
      await memberPage.getByTestId("space-switcher").click();
      await expect(memberPage.getByRole("menu")).toContainText("组织设置");
      await memberPage.keyboard.press("Escape");
      await memberPage.goto("/settings/organization");
      await expect(memberPage.getByTestId("member-row")).toHaveCount(2);
      expect(admin.organization?.id).toBeTruthy();
    } finally {
      await memberContext.close();
    }
  });

  test("T6 唯一管理员自己那行没有「⋯」；接口删自己 / 降自己都被拒；兜底 Toast", async ({
    page,
    browser,
  }) => {
    const admin = await login(page.context(), newEmail("admin"));
    await page.goto("/settings/organization");
    await expect(memberRow(page, admin.user.email).getByTestId("member-menu")).toHaveCount(0);
    const self = (await (await page.request.get("/api/organizations/current/members")).json())
      .members[0].id as string;
    const removed = await page.request.delete(`/api/organizations/current/members/${self}`);
    expect(removed.status()).toBe(409);
    expect(await removed.json()).toMatchObject({
      error: { code: "CANNOT_REMOVE_SELF", message: "不能移除自己。" },
    });
    const demoted = await page.request.patch(`/api/organizations/current/members/${self}`, {
      data: { role: "member" },
    });
    expect(demoted.status()).toBe(409);
    expect(await demoted.json()).toMatchObject({
      error: { code: "LAST_ADMIN", message: "组织至少保留一个管理员" },
    });
    // 管理员变成两个（对方真实登录成为正式成员后再升）后，自己那行只有「设为成员」，没有「移除成员」
    const other = newEmail("member");
    await page.request.post("/api/organizations/current/members", {
      data: { email: other },
    });
    const otherContext = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      extraHTTPHeaders: rateLimitHeaders.extraHTTPHeaders,
    });
    await login(otherContext, other); // 待加入行在登录时转成正式成员，id 也换了
    await otherContext.close();
    const otherId = (
      (await (await page.request.get("/api/organizations/current/members")).json()).members as {
        email: string;
        id: string;
      }[]
    ).find((m) => m.email === other)?.id as string;
    const promoted = await page.request.patch(`/api/organizations/current/members/${otherId}`, {
      data: { role: "admin" },
    });
    expect(promoted.status()).toBe(200);
    await page.reload();
    const selfRow = memberRow(page, admin.user.email);
    await selfRow.getByTestId("member-menu").click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "设为成员" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "移除成员" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    // 接口兜底：对别人的行模拟服务端拒绝删自己
    await page.route("**/api/organizations/current/members/*", async (route) => {
      if (route.request().method() !== "DELETE") return route.continue();
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "CANNOT_REMOVE_SELF",
            message: "不能移除自己。",
            requestId: "req-e2e",
            details: null,
          },
        }),
      });
    });
    await memberRow(page, other).getByTestId("member-menu").click();
    await page.getByRole("menuitem", { name: "移除成员" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "移除" }).click();
    await expect(page.getByText("无法移除")).toBeVisible();
    await expect(page.getByText("不能移除自己。")).toBeVisible();
    await page.unrouteAll({ behavior: "wait" });
  });

  test("T5 移除成员（二次确认）→ 行消失；对方再登录进不来：一个组织都不剩 → 整页 + 创建组织", async ({
    page,
    browser,
  }) => {
    const admin = await login(page.context(), newEmail("admin"));
    const memberEmail = newEmail("member");
    await page.request.post("/api/organizations/current/members", { data: { email: memberEmail } });
    const memberContext = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      extraHTTPHeaders: rateLimitHeaders.extraHTTPHeaders,
    });
    try {
      await login(memberContext, memberEmail);
      await page.goto("/settings/organization");
      const row = memberRow(page, memberEmail);
      await row.getByTestId("member-menu").click();
      await page.getByRole("menuitem", { name: "移除成员" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText("移除成员？");
      await expect(dialog).toContainText(
        `移除后，${memberEmail} 将无法再进入${admin.organization?.name}。已创建的数据会保留在空间里。`,
      );
      await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
      await dialog.getByRole("button", { name: "移除" }).click();
      await expect(row).toHaveCount(0);
      await expect(dialog).toHaveCount(0);

      // 对方再登录：一个组织都不剩 → 整页「你已不在任何组织」+ 创建组织
      const again = await login(memberContext, memberEmail);
      expect(again.organization).toBeNull();
      expect(again.removedFromOrganizationName).toBe(admin.organization?.name ?? null);
      const memberPage = await memberContext.newPage();
      await memberPage.goto("/");
      await expect(memberPage.getByTestId("no-organization-page")).toContainText(
        "你已不在任何组织",
      );
      await expect(memberPage.getByRole("complementary", { name: "侧边栏" })).toHaveCount(0);
      await expect(memberPage).toHaveTitle("Aguila");
      await memberPage.getByRole("button", { name: "创建组织" }).click();
      await waitForShell(memberPage);
      const local = memberEmail.slice(0, memberEmail.indexOf("@"));
      await expect(memberPage.getByTestId("switcher-organization")).toHaveText(`${local} 的组织`);
    } finally {
      await memberContext.close();
    }
  });

  test("被移除但还有别的组织：再登录进那个组织并 Toast 一次；直达原组织 → 整页「你已不在「X」」", async ({
    page,
    browser,
  }) => {
    const admin = await login(page.context(), newEmail("admin"));
    const memberEmail = newEmail("member");
    const memberContext = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      extraHTTPHeaders: rateLimitHeaders.extraHTTPHeaders,
    });
    try {
      const own = await login(memberContext, memberEmail); // 先有自己的个人组织
      await page.request.post("/api/organizations/current/members", {
        data: { email: memberEmail },
      });
      const joined = await login(memberContext, memberEmail);
      expect(joined.organization?.id).toBe(own.organization?.id);
      const memberPage = await memberContext.newPage();
      // 通过网址进入管理员的组织：切换空间
      await memberPage.goto(`/spaces/${admin.space?.id}`);
      await waitForShell(memberPage);
      await expect(memberPage.getByTestId("switcher-organization")).toHaveText(
        admin.organization?.name ?? "",
      );
      // 切换器菜单按组织分组：两个组织、当前项打勾
      await memberPage.getByTestId("space-switcher").click();
      const menu = memberPage.getByRole("menu");
      await expect(menu.getByTestId("switcher-org-label")).toHaveCount(2);
      // 两个组织都叫「默认空间」，按分组（加入顺序：自己的组织在前）定位
      const groups = menu.getByRole("group");
      await expect(groups).toHaveCount(2);
      await expect(groups.nth(1).getByRole("menuitemradio")).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(groups.nth(0).getByRole("menuitemradio")).toHaveAttribute(
        "aria-checked",
        "false",
      );
      // 菜单里点回自己的组织
      await groups.nth(0).getByRole("menuitemradio").click();
      await expect(memberPage).toHaveURL(/\/$/);
      await expect(memberPage.getByTestId("switcher-organization")).toHaveText(
        own.organization?.name ?? "",
      );
      // 再回到管理员的组织，让「上次使用的空间」是它
      await memberPage.goto(`/spaces/${admin.space?.id}`);
      await expect(memberPage).toHaveURL(/\/$/);
      await expect(memberPage.getByTestId("switcher-organization")).toHaveText(
        admin.organization?.name ?? "",
      );

      // 管理员移除对方
      const list = await (await page.request.get("/api/organizations/current/members")).json();
      const id = list.members.find((m: { email: string }) => m.email === memberEmail).id;
      const removed = await page.request.delete(`/api/organizations/current/members/${id}`);
      expect(removed.status()).toBe(204);
      // 对方页面下一次操作被送回登录页
      await memberPage.reload();
      await expect(memberPage).toHaveURL(/\/login$/);
      // 再登录走界面：登录成功后才出一次「你已不在「X」」Toast，并落在自己的组织
      const before = outboxCount(memberEmail);
      await memberPage.getByLabel("邮箱").fill(memberEmail);
      await memberPage.getByRole("button", { name: "发送验证码" }).click();
      await memberPage.getByLabel("验证码").pressSequentially(await nextCode(memberEmail, before), {
        delay: 30,
      });
      await expect(memberPage.getByText(`你已不在「${admin.organization?.name}」`)).toBeVisible();
      await waitForShell(memberPage);
      await expect(memberPage.getByTestId("switcher-organization")).toHaveText(
        own.organization?.name ?? "",
      );
      // 直达原组织网址 → 整页「你已不在「X」」+ 返回空间首页
      await memberPage.goto(`/spaces/${admin.space?.id}`);
      await expect(memberPage.getByTestId("not-member-page")).toContainText(
        `你已不在「${admin.organization?.name}」`,
      );
      await expect(memberPage.getByTestId("not-member-page")).toContainText(
        "你已被移出该组织。如需重新加入，请联系该组织的管理员。",
      );
      await memberPage.getByRole("button", { name: "返回空间首页" }).click();
      await expect(memberPage).toHaveURL(/\/$/);
      await expect(memberPage.getByTestId("space-switcher")).toBeVisible();
    } finally {
      await memberContext.close();
    }
  });
});
