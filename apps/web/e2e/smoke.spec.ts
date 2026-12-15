import { expect, test, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// 每个进程一个来源 IP：发码按 IP 每小时 30 次限流，本机反复跑 e2e 不能都算在 127.0.0.1 头上
// （本地 .env 的 TRUST_PROXY=loopback 让后端信任这个头）
test.use({
  extraHTTPHeaders: { "X-Forwarded-For": `198.51.100.${Math.floor(Math.random() * 200) + 1}` },
});

/** 每个用例一个新邮箱：同一邮箱 60 秒内只能发一次，共用会互相触发冷却。 */
function newEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

/** 本地 / CI 用 MAIL_TRANSPORT=file：验证码邮件写到 <FILE_STORAGE_DIR>/mail-outbox/，从那里读。 */
function outboxDir(): string {
  const env = readFileSync(join(process.cwd(), ".env"), "utf8");
  const dir = /^FILE_STORAGE_DIR=(.*)$/m.exec(env)?.[1]?.trim();
  if (!dir) throw new Error(".env 里没有 FILE_STORAGE_DIR");
  return join(process.cwd(), dir, "mail-outbox");
}

function latestCode(email: string): string {
  const suffix = `-${email.replace(/[^a-z0-9._-]/g, "_")}.eml`;
  const files = readdirSync(outboxDir())
    .filter((f) => f.endsWith(suffix))
    .sort();
  const latest = files.at(-1);
  const code = latest
    ? /\b(\d{6})\b/.exec(readFileSync(join(outboxDir(), latest), "utf8"))?.[1]
    : undefined;
  if (!code) throw new Error(`出站目录里没有 ${email} 的验证码邮件`);
  return code;
}

/** 走接口登录（Cookie 落在浏览器上下文里），页面本身另有一条完整走 UI 的用例。 */
async function loginViaApi(page: Page, email: string): Promise<void> {
  const sent = await page.request.post("/api/auth/codes", { data: { email } });
  expect(sent.status()).toBe(200);
  const verified = await page.request.post("/api/auth/verify", {
    data: { email, code: latestCode(email) },
  });
  expect(verified.status()).toBe(200);
}

test.describe("登录与路由（生产形态：Node 托管 API + 静态资源）", () => {
  test("未登录打开任意页面 → 跳到登录页第 1 步", async ({ page }) => {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "登录或注册" })).toBeVisible();
    await expect(page.getByRole("button", { name: "发送验证码" })).toBeDisabled();
  });

  test("界面走完两步登录 → 进入默认空间：侧栏显示组织与空间名、登录邮箱，标题带空间名", async ({
    page,
  }) => {
    const email = newEmail();
    await page.goto("/login");
    await page.getByLabel("邮箱").fill(email);
    await page.getByRole("button", { name: "发送验证码" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "输入验证码" })).toBeVisible();
    await page.getByLabel("验证码").pressSequentially(latestCode(email), { delay: 30 });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("complementary", { name: "侧边栏" })).toBeVisible();
    await expect(page.getByTestId("switcher-space")).toHaveText("默认空间");
    await expect(page.getByTestId("switcher-organization")).toHaveText(
      `${email.slice(0, email.indexOf("@"))} 的组织`,
    );
    await expect(page.getByTestId("sidebar-email")).toHaveText(email);
    await expect(page).toHaveTitle("默认空间 · Aguila");
  });
});

test.describe("组织与空间（已登录）", () => {
  let email: string;
  test.beforeEach(async ({ page }) => {
    email = newEmail();
    await loginViaApi(page, email);
  });

  test("首次进入：切换器旁一次性提示；「知道了」后刷新不再出现", async ({ page }) => {
    await page.goto("/");
    const tip = page.getByTestId("rename-tip");
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("组织名和空间名都可以修改");
    await expect(tip).toContainText("点这里查看空间列表，或打开组织设置改名。");
    await expect(page.getByRole("button", { name: "去修改" })).toBeFocused();
    await page.getByRole("button", { name: "知道了" }).click();
    await expect(tip).not.toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "系统状态" })).toBeVisible();
    await expect(page.getByTestId("rename-tip")).not.toBeVisible();
  });

  test("切换器菜单：组织名、当前空间带勾、组织设置；只有一个空间也照常打开；没有「新建空间」", async ({
    page,
  }) => {
    await page.goto("/");
    const trigger = page.getByTestId("space-switcher");
    await trigger.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu).toContainText(`${email.slice(0, email.indexOf("@"))} 的组织`);
    await expect(menu.getByRole("menuitemradio", { name: "默认空间" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(menu.getByText("新建空间")).toHaveCount(0);
    // 点当前空间只关闭菜单
    await menu.getByRole("menuitemradio", { name: "默认空间" }).click();
    await expect(menu).not.toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await trigger.click();
    await menu.getByRole("menuitem", { name: "组织设置" }).click();
    await expect(page).toHaveURL(/\/settings\/organization$/);
    await expect(page.getByRole("heading", { level: 1, name: "设置" })).toBeVisible();
    await expect(page).toHaveTitle("设置 · 默认空间 · Aguila");
  });

  test("改空间名：导航（切换器）与标题同步更新，刷新后仍是新名字", async ({ page }) => {
    await page.goto("/settings/organization");
    const row = page.getByTestId("space-row");
    await expect(row).toContainText("默认空间");
    await expect(row).toContainText("当前空间");
    await page.getByRole("button", { name: "重命名" }).click();
    const input = page.getByLabel("空间名");
    await expect(input).toHaveValue("默认空间");
    await expect(input).toBeFocused();
    await input.fill("华东销售空间");
    await expect(page.getByRole("button", { name: "保存" })).toBeEnabled();
    await input.press("Enter");
    await expect(page.getByText("已保存")).toBeVisible();
    await expect(page.getByTestId("space-name")).toHaveText("华东销售空间");
    // 切换器文字、菜单项、标题即时更新，不刷新页面
    await expect(page.getByTestId("switcher-space")).toHaveText("华东销售空间");
    await expect(page).toHaveTitle("设置 · 华东销售空间 · Aguila");
    await page.getByTestId("space-switcher").click();
    await expect(page.getByRole("menuitemradio", { name: "华东销售空间" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(page.getByTestId("space-name")).toHaveText("华东销售空间");
    await expect(page.getByTestId("switcher-space")).toHaveText("华东销售空间");
    await page.goto("/");
    await expect(page).toHaveTitle("华东销售空间 · Aguila");
  });

  test("空间名为空：保存禁用并提示「空间名不能为空」；Esc 取消恢复旧名", async ({ page }) => {
    await page.goto("/settings/organization");
    await page.getByRole("button", { name: "重命名" }).click();
    const input = page.getByLabel("空间名");
    await input.fill("   ");
    await expect(page.getByRole("button", { name: "保存" })).toBeDisabled();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("空间名不能为空")).toBeVisible();
    await page.getByRole("button", { name: "取消" }).click();
    await expect(page.getByTestId("space-name")).toHaveText("默认空间");
    await expect(page.getByRole("button", { name: "重命名" })).toBeFocused();
  });

  test("接口尝试创建第二个空间 → 409「0.0.1 每个组织只能有一个空间」；空间列表仍只有一个", async ({
    page,
  }) => {
    const res = await page.request.post("/api/spaces", { data: { name: "第二个空间" } });
    expect(res.status()).toBe(409);
    expect(await res.json()).toMatchObject({
      error: { code: "SPACE_LIMIT_REACHED", message: "0.0.1 每个组织只能有一个空间" },
    });
    const overview = await page.request.get("/api/organizations/current");
    expect((await overview.json()).spaces).toHaveLength(1);
    await page.goto("/settings/organization");
    await expect(page.getByTestId("space-row")).toHaveCount(1);
  });

  test("组织设置三张卡：组织名称可改并同步切换器；成员只有创建者；账户页可直达并可退出", async ({
    page,
  }) => {
    await page.goto("/settings/organization");
    await expect(page.getByRole("heading", { level: 1, name: "设置" })).toBeVisible();
    await expect(page.getByTestId("member-row")).toHaveCount(1);
    await expect(page.getByTestId("member-row")).toContainText(email);
    await expect(page.getByTestId("member-row")).toContainText("组织管理员");
    await page.getByRole("button", { name: "编辑" }).click();
    await page.getByLabel("组织名称").fill("林晓的销售团队");
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByText("已保存")).toBeVisible();
    await expect(page.getByTestId("switcher-organization")).toHaveText("林晓的销售团队");

    await page.getByRole("link", { name: "账户", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.locator("#main-content").getByTestId("account-email")).toHaveText(email);
    await page.getByRole("button", { name: "退出登录" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("已退出登录")).toBeVisible();
    await expect(page).toHaveTitle("Aguila");
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("布局壳渲染、健康检查成功、主题切换可记忆、无 console error", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    await page.goto("/");
    // 首次登录会弹一次性提示，先关掉再检查其余
    await page.getByRole("button", { name: "知道了" }).click();
    await expect(page.getByRole("complementary", { name: "侧边栏" })).toBeVisible();
    await expect(page.getByRole("link", { name: "概览" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "系统状态" })).toBeVisible();
    await expect(page.getByTestId("health-badge")).toHaveText(/正常/);
    await expect(page.getByText("数据库", { exact: true })).toBeVisible();

    const toggle = page.getByRole("button", { name: "切换到深色主题" });
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.getByRole("button", { name: "重新检查" }).click();
    await expect(page.getByTestId("health-badge")).toHaveText(/正常/);

    expect(consoleErrors).toEqual([]);
  });

  test("后端不可达时不白屏，显示错误与重试", async ({ page }) => {
    await page.route("**/api/health", (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("alert").filter({ hasText: "无法连接后端服务" })).toBeVisible();
    await expect(page.getByRole("button", { name: "重新检查" })).toBeEnabled();
  });

  test("点击目标不小于 44px（主按钮与导航）；行内小按钮与菜单项按设计稿 36px", async ({ page }) => {
    await page.goto("/");
    for (const name of ["切换到深色主题", "重新检查"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    for (const name of ["概览", "设置"]) {
      const box = await page.getByRole("link", { name, exact: true }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    const trigger = await page.getByTestId("space-switcher").boundingBox();
    expect(trigger!.height).toBeGreaterThanOrEqual(56);
  });

  test("窄屏：侧栏收为抽屉，切换器随抽屉，菜单向下弹出", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("complementary", { name: "侧边栏" })).toBeHidden();
    const open = page.getByRole("button", { name: "切换侧边栏" });
    await open.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId("space-switcher")).toBeVisible();
    await drawer.getByTestId("space-switcher").click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("data-side", "bottom");
    await page.keyboard.press("Escape");
  });
});
