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

  test("界面走完两步登录 → 进入工作空间，侧栏显示登录邮箱", async ({ page }) => {
    const email = newEmail();
    await page.goto("/login");
    await page.getByLabel("邮箱").fill(email);
    await page.getByRole("button", { name: "发送验证码" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "输入验证码" })).toBeVisible();
    await page.getByLabel("验证码").pressSequentially(latestCode(email), { delay: 30 });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("complementary", { name: "侧边栏" })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });
});

test.describe("脚手架冒烟（已登录）", () => {
  let email: string;
  test.beforeEach(async ({ page }) => {
    email = newEmail();
    await loginViaApi(page, email);
  });

  test("布局壳渲染、健康检查成功、主题切换可记忆、无 console error", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    await page.goto("/");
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

  test("设置·账户可直达，退出登录回到登录页", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { level: 1, name: "设置" })).toBeVisible();
    await expect(page.locator("#main-content").getByText(email)).toBeVisible();
    await page.getByRole("button", { name: "退出登录" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("已退出登录")).toBeVisible();
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("后端不可达时不白屏，显示错误与重试", async ({ page }) => {
    await page.route("**/api/health", (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("alert")).toContainText("无法连接后端服务");
    await expect(page.getByRole("button", { name: "重新检查" })).toBeEnabled();
  });

  test("点击目标不小于 44px", async ({ page }) => {
    await page.goto("/");
    for (const name of ["切换到深色主题", "重新检查"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
  });
});
