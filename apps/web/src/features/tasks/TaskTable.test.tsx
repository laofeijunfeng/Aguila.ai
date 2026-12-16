import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAt } from "@/test/render";
import {
  jsonError,
  jsonResponse,
  SELF_PERSON,
  shellRoutes,
  TASK,
  TASK_DONE,
  TASK_ID,
  TASKS,
  type Route,
} from "@/test/http";

const TASKS_PATH = "/api/tasks";
const TASK_PATH = `${TASKS_PATH}/${TASK_ID}`;

function withTasks(overrides: Record<string, Route> = {}) {
  return shellRoutes({
    [TASKS_PATH]: () => jsonResponse(200, TASKS),
    [TASK_PATH]: () => jsonResponse(200, { task: TASK }),
    ...overrides,
  });
}

/** 变更后的列表以服务端为准（变更后会按当前筛选静默重拉）：让 GET /api/tasks 反映 PATCH / DELETE 的结果。 */
function withServerState() {
  const state = { tasks: TASKS.tasks as typeof TASKS.tasks };
  const listRoute: Route = () =>
    jsonResponse(200, {
      tasks: state.tasks,
      counts: {
        all: state.tasks.length,
        notStarted: state.tasks.filter((task) => task.status === "not_started").length,
        inProgress: state.tasks.filter((task) => task.status === "in_progress").length,
        done: state.tasks.filter((task) => task.status === "done").length,
      },
      facets: TASKS.facets,
    });
  const replace = (task: (typeof TASKS.tasks)[number]) => {
    state.tasks = state.tasks.map((row) => (row.id === task.id ? task : row));
  };
  const drop = (id: string) => {
    state.tasks = state.tasks.filter((row) => row.id !== id);
  };
  return { state, listRoute, replace, drop };
}

describe("任务表格的完成与删除", () => {
  it("勾选完成：PATCH done、行变已完成、Toast「已完成」带「撤销」；撤销发 not_started", async () => {
    const doneTask = {
      ...TASK,
      status: "done" as const,
      completedBy: { user: { ...SELF_PERSON, removed: false }, source: "user" as const },
      completedAt: "2026-12-16T10:00:00.000Z",
    };
    const server = withServerState();
    const taskRoute: Route = (init) => {
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { status: string };
        const next = body.status === "done" ? doneTask : TASK;
        server.replace(next);
        return jsonResponse(200, { task: next });
      }
      return jsonResponse(200, { task: TASK });
    };
    const fetchMock = renderAt(
      "/tasks",
      withTasks({ [TASK_PATH]: taskRoute, [TASKS_PATH]: server.listRoute }),
    );
    await screen.findAllByTestId("task-row");
    fireEvent.click(screen.getByRole("checkbox", { name: `完成：${TASK.title}` }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        TASK_PATH,
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "done" }) }),
      ),
    );
    const undo = await screen.findByRole("button", { name: "撤销" });
    const toast = undo.closest("[data-sonner-toast]") as HTMLElement;
    expect(toast).toHaveTextContent("已完成");
    expect(toast).toHaveTextContent(TASK.title);
    expect(screen.getByRole("button", { name: TASK.title })).toHaveClass("line-through");
    fireEvent.click(undo);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        TASK_PATH,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "not_started" }),
        }),
      ),
    );
  });

  it("已完成行取消勾选：固定发 not_started，不发 toast", async () => {
    const reopened = {
      ...TASK_DONE,
      status: "not_started" as const,
      completedBy: null,
      completedAt: null,
    };
    const server = withServerState();
    const fetchMock = renderAt(
      "/tasks",
      withTasks({
        [TASKS_PATH]: server.listRoute,
        [`${TASKS_PATH}/${TASK_DONE.id}`]: (init) => {
          if (init?.method === "PATCH") {
            server.replace(reopened);
            return jsonResponse(200, { task: reopened });
          }
          return jsonResponse(200, { task: TASK_DONE });
        },
      }),
    );
    await screen.findAllByTestId("task-row");
    fireEvent.click(screen.getByRole("checkbox", { name: `取消完成：${TASK_DONE.title}` }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `${TASKS_PATH}/${TASK_DONE.id}`,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "not_started" }),
        }),
      ),
    );
    expect(
      await screen.findByRole("checkbox", { name: `完成：${TASK_DONE.title}` }),
    ).not.toBeChecked();
    expect(document.querySelector("[data-sonner-toast]")).toBeNull();
  });

  it("行尾菜单标记为进行中 → PATCH in_progress", async () => {
    const moved = { ...TASK, status: "in_progress" as const };
    const taskRoute: Route = (init) =>
      init?.method === "PATCH"
        ? jsonResponse(200, { task: moved })
        : jsonResponse(200, { task: TASK });
    const fetchMock = renderAt("/tasks", withTasks({ [TASK_PATH]: taskRoute }));
    await screen.findAllByTestId("task-row");
    fireEvent.pointerDown(screen.getByRole("button", { name: `更多操作：${TASK.title}` }), {
      button: 0,
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "标记为进行中" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        TASK_PATH,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "in_progress" }),
        }),
      ),
    );
  });

  it("删除任务：确认框写清后果 → 取消关闭 / 删除发 DELETE 并移除行", async () => {
    const server = withServerState();
    const taskRoute: Route = (init) => {
      if (init?.method === "DELETE") {
        server.drop(TASK_ID);
        return jsonResponse(204, null);
      }
      return jsonResponse(200, { task: TASK });
    };
    const fetchMock = renderAt(
      "/tasks",
      withTasks({ [TASK_PATH]: taskRoute, [TASKS_PATH]: server.listRoute }),
    );
    await screen.findAllByTestId("task-row");
    const toggle = screen.getByRole("button", { name: `更多操作：${TASK.title}` });
    fireEvent.pointerDown(toggle, { button: 0 });
    fireEvent.click(await screen.findByRole("menuitem", { name: "删除任务" }));
    const alert = await screen.findByRole("alertdialog", { name: "删除任务？" });
    expect(alert).toHaveTextContent(
      `删除后，「${TASK.title}」会从到期视图、任务列表和关联的记录里消失。`,
    );
    const cancel = within(alert).getByRole("button", { name: "取消" });
    await waitFor(() => expect(cancel).toHaveFocus());
    fireEvent.click(within(alert).getByRole("button", { name: "删除" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        TASK_PATH,
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryAllByTestId("task-row").some((el) => el.dataset.id === TASK_ID)).toBe(false);
  });

  it("操作失败：勾选失败 Toast「无法保存修改」「请稍后重试。」并保持原状", async () => {
    const taskRoute: Route = (init) =>
      init?.method === "PATCH"
        ? jsonError(500, "INTERNAL_ERROR", "服务暂时不可用")
        : jsonResponse(200, { task: TASK });
    renderAt("/tasks", withTasks({ [TASK_PATH]: taskRoute }));
    await screen.findAllByTestId("task-row");
    fireEvent.click(screen.getByRole("checkbox", { name: `完成：${TASK.title}` }));
    expect(await screen.findByText("无法保存修改")).toBeInTheDocument();
    expect(screen.getByText("请稍后重试。")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: `完成：${TASK.title}` })).not.toBeChecked();
  });
});

describe("任务详情面板", () => {
  it("点标题打开面板：显示字段与关联记录；状态改为进行中 PATCH in_progress", async () => {
    const moved = { ...TASK, status: "in_progress" as const };
    const taskRoute: Route = (init) =>
      init?.method === "PATCH"
        ? jsonResponse(200, { task: moved })
        : jsonResponse(200, { task: TASK });
    const fetchMock = renderAt("/tasks", withTasks({ [TASK_PATH]: taskRoute }));
    await screen.findAllByTestId("task-row");
    fireEvent.click(screen.getByRole("button", { name: TASK.title }));
    const sheet = await screen.findByRole("dialog", { name: "任务详情" });
    await within(sheet).findByRole("heading", { name: TASK.title });
    expect(within(sheet).getByText(/创建于/)).toBeInTheDocument();
    expect(within(sheet).getByText("星河智造")).toBeInTheDocument();
    expect(within(sheet).getByText("创建后不变")).toBeInTheDocument();

    const select = within(sheet).getByRole("combobox", { name: "状态" });
    fireEvent.keyDown(select, { key: "ArrowDown" });
    const listbox = await screen.findByRole("listbox");
    fireEvent.click(within(listbox).getByRole("option", { name: "进行中" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        TASK_PATH,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "in_progress" }),
        }),
      ),
    );
  });

  it("行内标题编辑：进入后预填可改，Enter 保存 PATCH title；Esc 取消不发请求", async () => {
    const renamed = { ...TASK, title: "回访采购负责人" };
    const taskRoute: Route = (init) =>
      init?.method === "PATCH"
        ? jsonResponse(200, { task: renamed })
        : jsonResponse(200, { task: TASK });
    const fetchMock = renderAt("/tasks", withTasks({ [TASK_PATH]: taskRoute }));
    await screen.findAllByTestId("task-row");
    fireEvent.click(screen.getByRole("button", { name: TASK.title }));
    const sheet = await screen.findByRole("dialog", { name: "任务详情" });
    await within(sheet).findByRole("heading", { name: TASK.title });

    fireEvent.click(within(sheet).getByRole("button", { name: "编辑标题" }));
    const input = within(sheet).getByRole("textbox", { name: "标题" });
    expect(input).toHaveValue(TASK.title);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(within(sheet).queryByRole("textbox", { name: "标题" })).not.toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("button", { name: "编辑标题" }));
    const again = within(sheet).getByRole("textbox", { name: "标题" });
    fireEvent.change(again, { target: { value: "回访采购负责人" } });
    fireEvent.keyDown(again, { key: "Enter" });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        TASK_PATH,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ title: "回访采购负责人" }),
        }),
      ),
    );
    expect(
      await within(sheet).findByRole("heading", { name: "回访采购负责人" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("已保存")).toBeInTheDocument();
  });
});
