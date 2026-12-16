import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAt } from "@/test/render";
import {
  jsonResponse,
  SELF_PERSON,
  shellRoutes,
  TASK_ASSISTANT,
  TASK_DONE,
  TASKS,
  type Route,
} from "@/test/http";

function withTasks(routes: Record<string, Route> = {}) {
  return shellRoutes({ "/api/tasks": () => jsonResponse(200, TASKS), ...routes });
}

describe("任务列表页", () => {
  it("默认展示「全部」页签：九列表头、三行任务，标题「任务 · Aguila」", async () => {
    renderAt("/tasks", withTasks());
    expect(await screen.findByRole("heading", { level: 1, name: "任务" })).toBeInTheDocument();
    expect(document.title).toBe("任务 · Aguila");
    const rows = await screen.findAllByTestId("task-row");
    expect(rows).toHaveLength(3);
    for (const label of ["任务", "关联记录", "指派人", "到期日", "优先级", "状态", "来源"]) {
      expect(screen.getByRole("columnheader", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText("发合同初稿")).toBeInTheDocument();
    expect(screen.getByText("寄出报价单")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建任务" })).toBeInTheDocument();
  });

  it("状态筛选：点「已完成」发带 status=done 的请求并只渲染筛后行", async () => {
    const fetchMock = renderAt(
      "/tasks",
      withTasks({
        "/api/tasks?status=done": () =>
          jsonResponse(200, {
            tasks: [TASK_DONE],
            counts: TASKS.counts,
            facets: TASKS.facets,
          }),
      }),
    );
    await screen.findAllByTestId("task-row");
    const doneRadio = screen
      .getAllByRole("radio")
      .find((el) => el.textContent?.includes("已完成"))!;
    fireEvent.click(doneRadio);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/tasks?status=done",
        expect.objectContaining({ method: "GET" }),
      ),
    );
    await waitFor(() => expect(screen.getAllByTestId("task-row")).toHaveLength(1));
    expect(screen.getByTestId("task-row")).toHaveAttribute("data-id", TASK_DONE.id);
  });

  it("空态：无任务时页头只留标题，空态里给「新建任务」入口", async () => {
    renderAt("/tasks", shellRoutes());
    expect(await screen.findByText("还没有任务")).toBeInTheDocument();
    expect(screen.getByText("在客户记录页里建，或在这里直接新建。")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "新建任务" })).toHaveLength(1);
    expect(screen.queryByTestId("task-row")).not.toBeInTheDocument();
  });

  it("筛选无结果：显示说明与「清除筛选」，清除后回到全量并重新请求", async () => {
    const fetchMock = renderAt(
      "/tasks",
      withTasks({
        "/api/tasks?assignee=assistant": () =>
          jsonResponse(200, {
            tasks: [],
            counts: TASKS.counts,
            facets: { ...TASKS.facets, memberIds: [SELF_PERSON.id] },
          }),
      }),
    );
    await screen.findAllByTestId("task-row");
    const trigger = screen.getByRole("combobox", { name: "按指派人筛选" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const listbox = await screen.findByRole("listbox");
    fireEvent.click(within(listbox).getByRole("option", { name: "助理" }));
    expect(await screen.findByText("没有匹配的任务")).toBeInTheDocument();
    expect(screen.getByText("没有指派给助理的任务。")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "清除筛选" }));
    await waitFor(() => expect(screen.getAllByTestId("task-row")).toHaveLength(3));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/tasks",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("筛选「进行中」时勾选完成：行立刻移出列表，并按当前筛选静默重拉（计数以服务端为准）", async () => {
    let completed = false;
    const inProgress = () =>
      jsonResponse(200, {
        tasks: completed ? [] : [TASK_ASSISTANT],
        counts: completed ? { ...TASKS.counts, inProgress: 0, done: 2 } : TASKS.counts,
        facets: TASKS.facets,
      });
    const fetchMock = renderAt(
      "/tasks",
      withTasks({
        "/api/tasks?status=in_progress": inProgress,
        [`/api/tasks/${TASK_ASSISTANT.id}`]: () => {
          completed = true;
          return jsonResponse(200, {
            task: {
              ...TASK_ASSISTANT,
              status: "done",
              completedBy: { user: { ...SELF_PERSON, removed: false }, source: "user" },
              completedAt: "2026-12-16T10:00:00.000Z",
            },
          });
        },
      }),
    );
    await screen.findAllByTestId("task-row");
    const radio = screen.getAllByRole("radio").find((el) => el.textContent?.includes("进行中"))!;
    fireEvent.click(radio);
    await waitFor(() => expect(screen.getAllByTestId("task-row")).toHaveLength(1));
    expect(screen.getByTestId("task-row")).toHaveAttribute("data-id", TASK_ASSISTANT.id);

    fireEvent.click(screen.getByRole("checkbox", { name: `完成：${TASK_ASSISTANT.title}` }));
    // 不再匹配「进行中」的行不会留在列表里
    await waitFor(() => expect(screen.queryByTestId("task-row")).not.toBeInTheDocument());
    // 变更后就地更新 + 按当前筛选重拉（保留上一批行期间 busy）
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/tasks/${TASK_ASSISTANT.id}`,
      expect.objectContaining({ method: "PATCH" }),
    );
    const refetches = fetchMock.mock.calls.filter(
      ([url]) => url === "/api/tasks?status=in_progress",
    );
    expect(refetches.length).toBeGreaterThanOrEqual(2);
    // 重拉后没有匹配 → 无结果空态，计数来自服务端
    expect(await screen.findByText("没有匹配的任务")).toBeInTheDocument();
    expect(screen.getByText(/没有「进行中」/)).toBeInTheDocument();
  });

  it("到期页签：占位卡片「暂无到期任务」，页签保留", async () => {
    renderAt("/tasks", shellRoutes());
    await screen.findByText("还没有任务");
    // Radix Tabs 的方向键从当前聚焦的 tab 出发：先聚焦再按键
    const allTab = screen.getByRole("tab", { name: "全部" });
    allTab.focus();
    fireEvent.keyDown(allTab, { key: "ArrowLeft" });
    expect(await screen.findByText("暂无到期任务")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "到期" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "全部" })).toBeInTheDocument();
  });
});
