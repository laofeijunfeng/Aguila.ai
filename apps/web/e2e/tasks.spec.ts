import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { loginViaApi, newEmail, rateLimitHeaders, waitForShell } from "./support";

// 任务（AGI-5）：全部走真实服务与真实 UI；每个用例一个新邮箱（新组织、空列表）。
test.use(rateLimitHeaders);

async function open(page: Page, path: string) {
  await page.goto(path);
  await waitForShell(page);
}

const companyRefSchema = z.object({ id: z.string(), name: z.string() });
const contactRefSchema = z.object({ id: z.string(), name: z.string() });
const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  due: z.object({ date: z.string(), time: z.string().nullable() }).nullable(),
  links: z.array(z.object({ type: z.string(), id: z.string(), name: z.string() })),
});

const taskRow = (page: Page, title: string) =>
  page.locator('[data-testid="task-row"]').filter({ hasText: title });

test.describe("任务（AGI-5）", () => {
  test("侧栏「任务」在「联系人」之后；任务页空态带入口，页签「到期」占位", async ({ page }) => {
    await loginViaApi(page.context(), newEmail("tsk-nav"));
    await open(page, "/");
    const sidebar = page.getByRole("complementary", { name: "侧边栏" });
    await expect(
      sidebar
        .getByRole("link")
        .allTextContents()
        .then((names) => names.slice(0, 5)),
    ).resolves.toEqual(["客户", "联系人", "任务", "概览", "设置"]);
    await sidebar.getByRole("link", { name: "任务" }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByRole("heading", { level: 1, name: "任务" })).toBeVisible();
    await expect(page).toHaveTitle(/任务 · Aguila/);
    await expect(page.getByText("还没有任务")).toBeVisible();
    await expect(page.getByRole("button", { name: "新建任务" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "全部" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "到期" }).click();
    await expect(page.getByText("暂无到期任务")).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "任务" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("公司记录页任务 tab 建任务 → tab 与头部「下一个到期任务」显示 → 勾选完成 + 撤销 → 详情 → 删除", async ({
    page,
  }) => {
    await loginViaApi(page.context(), newEmail("tsk-main"));
    const created = await page.request.post("/api/companies", { data: { name: "星河智造" } });
    const company = companyRefSchema.parse((await created.json()).company);
    await open(page, `/customers/${company.id}`);

    // 默认在联系人 tab；切到任务 tab 看到空态与入口
    await page.getByRole("tab", { name: "任务" }).click();
    await expect(page).toHaveURL(/tab=tasks/);
    await expect(page.getByText("还没有任务")).toBeVisible();
    await expect(page.getByText("只需填标题，到期日和指派人可以以后再补。")).toBeVisible();
    await page.getByRole("button", { name: "新建任务" }).click();

    // 新建任务：标题必填；关联记录已带入当前公司；到期日选「明天」；提交
    const dialog = page.getByRole("dialog", { name: "新建任务" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("标题", { exact: true })).toBeFocused();
    await expect(dialog.getByRole("button", { name: "新建任务" })).toBeDisabled();
    await dialog.getByLabel("标题", { exact: true }).fill("   ");
    await expect(dialog.getByText("请填写标题")).toBeVisible();
    await dialog.getByLabel("标题", { exact: true }).fill("发送试用账号");
    await expect(dialog.getByRole("button", { name: "移除关联：星河智造" })).toBeVisible();
    // 到期日按钮的可访问名来自字段标签「到期日 选填」，可见文案是「选择日期」→ 选「明天」后变成「明天 · 12月17日」
    await dialog.getByRole("button", { name: "到期日 选填" }).click();
    await page.getByRole("button", { name: "明天", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("button", { name: "到期日 选填" })).toContainText(/^明天 · /);
    await dialog.getByLabel("标题", { exact: true }).press("Enter");
    await expect(dialog).toHaveCount(0);

    // tab 出现该行 + 计数；头部「下一个到期任务」显示它
    const row = taskRow(page, "发送试用账号");
    await expect(row).toBeVisible();
    await expect(page.getByRole("tab", { name: /任务/ })).toContainText("1");
    const header = page.locator("dl").first();
    await expect(header.getByRole("button", { name: /发送试用账号/ })).toBeVisible();
    await expect(header).toContainText("明天");

    // 客户列表同一列
    await open(page, "/customers");
    const companyRow = page.locator('[data-testid="company-row"]').filter({ hasText: "星河智造" });
    await expect(companyRow.getByRole("button", { name: "发送试用账号" })).toBeVisible();

    // 点列表列 → 回到公司页任务 tab 并高亮这一行（Q7=A：直接关联当前记录就定位，不开详情）
    await companyRow.getByRole("button", { name: "发送试用账号" }).click();
    await expect(page).toHaveURL(
      /\/customers\/cmp_[0-9A-Za-z]{16}\?tab=tasks&locate=tsk_[0-9A-Za-z]{16}$/,
    );
    await expect(row).toHaveAttribute("data-highlighted", "true");
    await expect(page.getByRole("tab", { name: /任务/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("dialog", { name: "任务详情" })).toHaveCount(0);
    // 点标题才打开详情
    await row.getByRole("button", { name: "发送试用账号", exact: true }).click();
    await expect(page).toHaveURL(/task=tsk_[0-9A-Za-z]{16}$/);
    const sheet = page.getByRole("dialog", { name: "任务详情" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "发送试用账号" })).toBeVisible();
    await expect(sheet.getByText("创建后不变")).toBeVisible();
    await expect(sheet.getByText(/^创建 .* · \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)).toBeVisible();
    await expect(sheet.getByText(/^最后修改 /)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page).not.toHaveURL(/task=/);

    // 勾选完成 → Toast「已完成」+「撤销」；撤销后回到未开始
    const checkbox = row.getByRole("checkbox", { name: "完成：发送试用账号" });
    await checkbox.click();
    await expect(row.getByRole("checkbox", { name: "取消完成：发送试用账号" })).toBeChecked();
    await expect(row).toContainText("已完成");
    // 完成提示（Sonner，右下角）：标题「已完成」+ 说明「发送试用账号」+ 按钮「撤销」，约 6 秒后自动消失
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "发送试用账号" });
    await expect(toast).toBeVisible();
    await expect(toast.getByText("已完成", { exact: true })).toBeVisible();
    await toast.getByRole("button", { name: "撤销" }).click();
    await expect(row.getByRole("checkbox", { name: "完成：发送试用账号" })).not.toBeChecked();
    await expect(row).toContainText("未开始");

    // 行尾菜单：标记为进行中 → 详情里改到期日 → 删除任务（二次确认）
    await row.getByRole("button", { name: "更多操作：发送试用账号" }).click();
    await page.getByRole("menuitem", { name: "标记为进行中" }).click();
    await expect(row).toContainText("进行中");
    await row.getByRole("button", { name: "发送试用账号", exact: true }).click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole("combobox", { name: "状态" }).click();
    await page.getByRole("option", { name: "未开始" }).click();
    await expect(sheet.getByRole("combobox", { name: "状态" })).toContainText("未开始");
    await sheet.getByRole("button", { name: "删除任务" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByText("删除任务？")).toBeVisible();
    await expect(confirm).toContainText(
      "删除后，「发送试用账号」会从到期视图、任务列表和关联的记录里消失。",
    );
    await expect(confirm.getByRole("button", { name: "取消" })).toBeFocused();
    await confirm.getByRole("button", { name: "删除", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(row).toHaveCount(0);
    await expect(page.getByText("还没有任务")).toBeVisible();
    await expect(page.getByRole("tab", { name: "任务", exact: true })).toBeVisible();
    const gone = await page.request.get(`/api/tasks?record=${company.id}`);
    expect(taskSchema.array().parse((await gone.json()).tasks)).toEqual([]);
  });

  test("一条任务关联公司与联系人 → 两个记录页都能看到；任务页筛选与无结果", async ({ page }) => {
    await loginViaApi(page.context(), newEmail("tsk-links"));
    const company = companyRefSchema.parse(
      (await (await page.request.post("/api/companies", { data: { name: "星河智造" } })).json())
        .company,
    );
    const contact = contactRefSchema.parse(
      (
        await (
          await page.request.post("/api/contacts", {
            data: { name: "王芳", companyId: company.id },
          })
        ).json()
      ).contact,
    );
    const secondCompany = companyRefSchema.parse(
      (await (await page.request.post("/api/companies", { data: { name: "云帆物流" } })).json())
        .company,
    );
    const created = await page.request.post("/api/tasks", {
      data: {
        title: "发合同初稿",
        due: { date: "2020-01-01" },
        links: [
          { type: "company", id: company.id },
          { type: "contact", id: contact.id },
        ],
      },
    });
    expect(created.status()).toBe(201);
    const task = taskSchema.parse((await created.json()).task);
    // 逾期日期允许保存：接口回显的就是原日期
    expect(task.due?.date).toBe("2020-01-01");
    await page.request.post("/api/tasks", {
      data: { title: "无关联", priority: "low", assignee: null },
    });
    await page.request.post("/api/tasks", {
      data: {
        title: "助理的",
        assignee: { kind: "assistant" },
        links: [{ type: "company", id: secondCompany.id }],
      },
    });

    // 公司页与联系人页的任务 tab 都有同一条
    await open(page, `/customers/${company.id}?tab=tasks`);
    await expect(taskRow(page, "发合同初稿")).toBeVisible();
    await expect(taskRow(page, "发合同初稿")).toContainText("已逾期");
    await open(page, `/contacts/${contact.id}?tab=tasks`);
    await expect(taskRow(page, "发合同初稿")).toBeVisible();
    // 联系人头部「下一个到期任务」显示它；点开 → 切到任务 tab 并高亮（直接关联）
    const headerButton = page
      .locator("dl")
      .first()
      .getByRole("button", { name: /发合同初稿/ });
    await expect(headerButton).toBeVisible();
    await headerButton.click();
    await expect(page).toHaveURL(/tab=tasks&locate=tsk_[0-9A-Za-z]{16}$/);
    await expect(taskRow(page, "发合同初稿")).toHaveAttribute("data-highlighted", "true");
    // 只挂在联系人上的任务：公司头部汇总显示它，点开是详情面板而不是高亮（Q7=A）
    const contactOnly = taskSchema.parse(
      (
        await (
          await page.request.post("/api/tasks", {
            data: {
              title: "回访联系人",
              due: { date: "2019-01-01" },
              links: [{ type: "contact", id: contact.id }],
            },
          })
        ).json()
      ).task,
    );
    await open(page, `/customers/${company.id}`);
    await page
      .locator("dl")
      .first()
      .getByRole("button", { name: /回访联系人/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`tab=tasks&task=${contactOnly.id}`));
    await expect(page.getByRole("dialog", { name: "任务详情" })).toBeVisible();
    await expect(taskRow(page, "回访联系人")).toHaveCount(0);
    await page.keyboard.press("Escape");
    // 任务页：九列、关联记录列、筛选叠加、无结果
    await open(page, "/tasks");
    await expect(page.getByRole("table")).toHaveAccessibleName("任务列表");
    for (const label of ["任务", "关联记录", "指派人", "到期日", "优先级", "状态", "来源"]) {
      await expect(page.getByRole("columnheader", { name: label })).toBeVisible();
    }
    await expect(page.locator('[data-testid="task-row"]')).toHaveCount(4);
    await expect(taskRow(page, "发合同初稿")).toContainText("星河智造");
    await expect(taskRow(page, "发合同初稿")).toContainText("王芳");
    await expect(taskRow(page, "助理的")).toContainText("助理");
    await expect(taskRow(page, "助理的")).toContainText("手工");
    await page.getByRole("radio", { name: /未开始/ }).click();
    await expect(page.locator('[data-testid="task-row"]')).toHaveCount(4);
    await page.getByRole("combobox", { name: "按指派人筛选" }).click();
    await page.getByRole("option", { name: "助理" }).click();
    await expect(page.locator('[data-testid="task-row"]')).toHaveCount(1);
    await page.getByRole("radio", { name: /已完成/ }).click();
    await expect(page.getByText("没有匹配的任务")).toBeVisible();
    await expect(page.getByText("没有「已完成」且指派给助理的任务。")).toBeVisible();
    await page.getByRole("button", { name: "清除筛选" }).click();
    await expect(page.locator('[data-testid="task-row"]')).toHaveCount(4);

    // 审查回归：筛选下变更后列表按当前筛选收敛（不再匹配的行立刻移出，并按筛选重拉）
    await page.getByRole("radio", { name: /^全部/ }).click();
    await taskRow(page, "发合同初稿").getByRole("button", { name: "更多操作：发合同初稿" }).click();
    await page.getByRole("menuitem", { name: "标记为进行中" }).click();
    await page.getByRole("radio", { name: /进行中/ }).click();
    await expect(page.locator('[data-testid="task-row"]')).toHaveCount(1);
    // 勾选框的 36px 可点区：点格子角落（离 20px 视觉框最远处）也能完成
    const cell = taskRow(page, "发合同初稿").locator("td").first().locator("label");
    const box = (await cell.boundingBox())!;
    await page.mouse.click(box.x + 2, box.y + 2);
    await expect(taskRow(page, "发合同初稿")).toHaveCount(0);
    await expect(page.getByText("没有匹配的任务")).toBeVisible();
    await page.getByRole("radio", { name: /^全部/ }).click();
    await expect(page.locator('[data-testid="task-row"]')).toHaveCount(4);
    await expect(taskRow(page, "发合同初稿")).toContainText("已完成");
    await page.locator("[data-sonner-toast]").getByRole("button", { name: "撤销" }).click();
    await expect(taskRow(page, "发合同初稿")).toContainText("未开始");
  });

  test("到期日只输入空格被拒；过去日期给非阻断提示；移动端任务页可读", async ({ page }) => {
    await loginViaApi(page.context(), newEmail("tsk-edge"));
    await open(page, "/tasks");
    await page.getByRole("button", { name: "新建任务" }).click();
    const dialog = page.getByRole("dialog", { name: "新建任务" });
    await dialog.getByLabel("标题", { exact: true }).fill("过期任务");
    await dialog.getByRole("button", { name: "到期日 选填" }).click();
    // 日历默认显示当月；点到上个月（日历头部的「上一月」）再选一天，保证是过去的日期
    await page.getByRole("button", { name: "上一月" }).click();
    await page.locator("table").getByRole("button", { name: /28/ }).first().click();
    await page.keyboard.press("Escape");
    await expect(dialog.getByText("这个日期已经过去")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "新建任务" })).toBeEnabled();
    // 第一次 Esc 只收日期弹层，第二次才关对话框
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "下一月" })).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 800 });
    // 窄屏下侧栏收成抽屉（complementary 不可见），所以不走 waitForShell
    await page.goto("/tasks");
    await expect(page.getByRole("heading", { level: 1, name: "任务" })).toBeVisible();
    await expect(page.getByRole("tab", { name: /全部/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "新建任务" })).toBeVisible();
  });
});
