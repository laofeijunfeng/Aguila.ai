import { expect, test } from "@playwright/test";

test.describe("脚手架冒烟（生产形态：Node 托管 API + 静态资源）", () => {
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
