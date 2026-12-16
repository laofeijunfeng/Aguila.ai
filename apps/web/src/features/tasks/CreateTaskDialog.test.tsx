import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAt } from "@/test/render";
import {
  jsonError,
  jsonResponse,
  SELF_PERSON,
  shellRoutes,
  TASK,
  TASKS,
  type Route,
} from "@/test/http";

const TASKS_PATH = "/api/tasks";

function withTasks(overrides: Record<string, Route> = {}) {
  return shellRoutes({ [TASKS_PATH]: () => jsonResponse(200, TASKS), ...overrides });
}

async function openDialog(routes: Record<string, Route> = {}) {
  const fetchMock = renderAt("/tasks", withTasks(routes));
  await screen.findAllByTestId("task-row");
  const trigger = screen.getByRole("button", { name: "新建任务" });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "新建任务" });
  return { dialog, trigger, fetchMock };
}

const titleInput = () => screen.getByRole("textbox", { name: "标题" });
const submitButton = () => screen.getByRole("button", { name: "新建任务" });

describe("新建任务对话框", () => {
  it("初始标题为空时主按钮禁用；纯空白显示「请填写标题」并禁用；填入标题后可提交", async () => {
    const { dialog } = await openDialog();
    expect(within(dialog).getByText("只需填标题，其余可以以后再补。")).toBeInTheDocument();
    await waitFor(() => expect(titleInput()).toHaveFocus());
    expect(submitButton()).toBeDisabled();

    fireEvent.change(titleInput(), { target: { value: "   " } });
    const error = await within(dialog).findByText("请填写标题");
    expect(error).toHaveAttribute("role", "alert");
    expect(titleInput()).toHaveAttribute("aria-invalid", "true");
    expect(submitButton()).toBeDisabled();

    fireEvent.change(titleInput(), { target: { value: "发合同初稿" } });
    expect(within(dialog).queryByText("请填写标题")).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it("默认指派人 = 当前用户并标「（你）」，默认优先级「普通」", async () => {
    const { dialog } = await openDialog();
    const assignee = within(dialog).getByRole("combobox", { name: /^指派人/ });
    expect(assignee).toHaveTextContent(SELF_PERSON.email);
    expect(assignee).toHaveTextContent("（你）");
    expect(within(dialog).getByRole("radio", { name: "普通" })).toBeChecked();
  });

  it("提交：POST 带标题、默认优先级与当前用户为指派人；成功后关闭并回调插入新行", async () => {
    const created = { ...TASK, id: "tsk_1aBcDeFgHiJkLm2n", title: "发合同初稿" };
    const tasks: Route = (init) =>
      init?.method === "POST" ? jsonResponse(201, { task: created }) : jsonResponse(200, TASKS);
    const { fetchMock } = await openDialog({ [TASKS_PATH]: tasks });
    fireEvent.change(titleInput(), { target: { value: " 发合同初稿 " } });
    fireEvent.submit(titleInput().closest("form")!);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      TASKS_PATH,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          title: "发合同初稿",
          priority: "normal",
          assignee: { kind: "member", userId: SELF_PERSON.id },
        }),
      }),
    );
  });

  it("服务端 400：字段文案就近显示并保留输入与对话框", async () => {
    const tasks: Route = (init) =>
      init?.method === "POST"
        ? jsonError(400, "LINKED_RECORD_NOT_FOUND", "关联的记录不存在")
        : jsonResponse(200, TASKS);
    const { dialog } = await openDialog({ [TASKS_PATH]: tasks });
    fireEvent.change(titleInput(), { target: { value: "发合同初稿" } });
    fireEvent.click(submitButton());
    const error = await within(dialog).findByText("关联的记录不存在");
    expect(error).toHaveAttribute("role", "alert");
    expect(screen.queryByText("无法新建任务")).not.toBeInTheDocument();
    expect(titleInput()).toHaveValue("发合同初稿");
    expect(within(dialog).getByRole("button", { name: "新建任务" })).toBeEnabled();
  });
});
