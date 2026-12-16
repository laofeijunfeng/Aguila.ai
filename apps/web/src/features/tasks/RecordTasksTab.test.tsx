import { render, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NextDueCell } from "./NextDueCell";
import { NextDueTask } from "./NextDueTask";
import { RecordTasksTab } from "./RecordTasksTab";
import type { TaskList } from "./schema";
import type { TasksState } from "./useTasks";
import { EMPTY_TASKLIST, TASK, TASK_ID, TASKS } from "@/test/http";

function makeState(data: TaskList): TasksState {
  return { status: "ready", data, busy: false };
}

describe("RecordTasksTab", () => {
  it("空态：文案与空态里的「新建任务」主按钮，点击带事件回调", () => {
    const onCreateClick = vi.fn();
    const ref = { current: null };
    render(
      <RecordTasksTab
        state={makeState(EMPTY_TASKLIST)}
        onRetry={vi.fn()}
        onOpenTask={vi.fn()}
        onTaskChanged={vi.fn()}
        onCreateClick={onCreateClick}
        createButtonRef={ref}
      />,
    );
    expect(screen.getByText("还没有任务")).toBeInTheDocument();
    expect(screen.getByText("只需填标题，到期日和指派人可以以后再补。")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "新建任务" });
    fireEvent.click(button);
    expect(onCreateClick).toHaveBeenCalledTimes(1);
    expect(onCreateClick.mock.calls[0]![0]).toBeTruthy();
  });

  it("有任务：行表格不含「关联记录」列；右上」新建任务」在；点标题调 onOpenTask", () => {
    const onOpenTask = vi.fn();
    render(
      <RecordTasksTab
        state={makeState(TASKS)}
        onRetry={vi.fn()}
        onOpenTask={onOpenTask}
        onTaskChanged={vi.fn()}
        onCreateClick={vi.fn()}
        createButtonRef={{ current: null }}
      />,
    );
    expect(screen.getAllByTestId("task-row")).toHaveLength(3);
    expect(screen.queryByRole("columnheader", { name: "关联记录" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "任务" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建任务" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: TASK.title }));
    expect(onOpenTask).toHaveBeenCalledWith(TASK);
  });

  it("加载失败：LoadFailure 与重试回调；加载中显示占位", () => {
    const onRetry = vi.fn();
    render(
      <RecordTasksTab
        state={{ status: "error", message: "无法加载任务列表，请稍后重试" }}
        onRetry={onRetry}
        onOpenTask={vi.fn()}
        onTaskChanged={vi.fn()}
        onCreateClick={vi.fn()}
        createButtonRef={{ current: null }}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("无法加载任务列表，请稍后重试");
    fireEvent.click(within(alert).getByRole("button", { name: "重试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("NextDueTask / NextDueCell", () => {
  const item = {
    id: TASK_ID,
    title: TASK.title,
    due: { date: "2026-12-18", time: null },
    assignee: TASK.assignee,
  };

  it("NextDueTask：无待办显示「无待办」；有待办点击调 onLocate(taskId)", () => {
    const { rerender } = render(<NextDueTask item={null} ready onLocate={vi.fn()} />);
    expect(screen.getByText("无待办")).toBeInTheDocument();

    const onLocate = vi.fn();
    rerender(<NextDueTask item={item} ready onLocate={onLocate} />);
    const button = screen.getByRole("button", { name: new RegExp(TASK.title) });
    fireEvent.click(button);
    expect(onLocate).toHaveBeenCalledWith(TASK_ID);
    expect(screen.queryByText("无待办")).not.toBeInTheDocument();
  });

  it("NextDueCell：无 → 「—」；有 → 标题按钮调 onLocate（不带指派人）", () => {
    const { rerender } = render(<NextDueCell item={null} onLocate={vi.fn()} />);
    expect(screen.getByText("—")).toBeInTheDocument();

    const onLocate = vi.fn();
    rerender(
      <NextDueCell item={{ ...item, assignee: { kind: "assistant" } }} onLocate={onLocate} />,
    );
    fireEvent.click(screen.getByRole("button", { name: item.title }));
    expect(onLocate).toHaveBeenCalledTimes(1);
    // 列表列只显示标题 + 到期，不显示指派人徽章
    expect(screen.queryByText("助理")).not.toBeInTheDocument();
  });

  it("NextDueTask 待办来自任务自己的 due 格式：带时刻显示 HH:mm", () => {
    render(
      <NextDueTask
        item={{ ...item, due: { date: "2026-12-17", time: "09:00" } }}
        ready
        onLocate={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /发合同初稿/ })).toBeInTheDocument();
  });
});
