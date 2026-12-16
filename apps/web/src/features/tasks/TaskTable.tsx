import { useRef, useState, type ReactNode } from "react";
import { Check, Ellipsis, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { dismissToast, toastError, toastSuccess } from "@/lib/toast";
import { cn } from "cn";
import { updateTask } from "./api";
import { DeleteTaskDialog } from "./DeleteTaskDialog";
import {
  AssigneeCell,
  DueCell,
  LinkChips,
  PriorityCell,
  SourceCell,
  StatusBadge,
} from "./TaskCells";
import type { Task, TaskStatus, UpdateTaskInput } from "./schema";

interface TaskTableProps {
  tasks: Task[];
  /** 任务列表显示「关联记录」列；记录页任务 tab 不显示。 */
  showLinks: boolean;
  onOpen: (task: Task) => void;
  /** next === null 表示已删除；prevId 是被操作的上一行 id。 */
  onTaskChanged: (next: Task | null, prevId: string) => void;
  /** 定位高亮的行（「下一个到期任务」点进来）。 */
  highlightId?: string | null;
  /** 刚建好的行：高亮 + 行内「已创建」（读屏经 ListCard 的 aria-live 播报）。 */
  createdId?: string | null;
  emptyState?: ReactNode;
}

/**
 * 任务行表格（任务列表与记录页任务 tab 共用）：
 * 行首勾选 = 完成（再点 = 取消完成，固定回「未开始」并清空完成信息）；
 * 标题点开详情；行尾「⋯」= 标记为进行中 / 标记为未开始 → 分隔 → 删除任务。
 * 已完成行标题加删除线；失败 Toast「无法保存修改」并保留原状。
 */
export function TaskTable({
  tasks,
  showLinks,
  onOpen,
  onTaskChanged,
  highlightId = null,
  createdId = null,
  emptyState,
}: TaskTableProps) {
  // 正在保存的行：勾选框与菜单暂时禁用，避免连点重复提交
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  // 从行尾菜单删除后，被删行的「⋯」已卸载：把焦点交回表格（下一行的菜单，或表格本身）
  const containerRef = useRef<HTMLDivElement | null>(null);
  // 这次关闭确认框是因为「真的删掉了」（而非取消 / Esc）：只有这时才把焦点交回表格
  const deletedViaMenu = useRef<string | null>(null);

  async function patch(task: Task, body: UpdateTaskInput): Promise<Task | null> {
    setBusyId(task.id);
    try {
      const next = await updateTask(task.id, body);
      onTaskChanged(next, task.id);
      return next;
    } catch {
      toastError("无法保存修改", "请稍后重试。");
      return null;
    } finally {
      setBusyId(null);
    }
  }

  async function toggleDone(task: Task, done: boolean) {
    const next = await patch(task, { status: done ? "done" : "not_started" });
    if (next === null || !done) return;
    const toastId = toastSuccess("已完成", task.title, {
      duration: 6000,
      action: {
        label: "撤销",
        onClick: () => {
          // 点了「撤销」就把提示收掉，不让它带着「撤销」再挂几秒
          dismissToast(toastId);
          void patch(task, { status: "not_started" });
        },
      },
    });
  }

  function setStatus(task: Task, status: TaskStatus) {
    if (task.status === status) return;
    void patch(task, { status });
  }

  const columnCount = showLinks ? 9 : 8;

  return (
    <div ref={containerRef} tabIndex={-1} className="outline-none">
      <Table>
        <TableCaption className="sr-only">任务列表</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className="w-9">
              <span className="sr-only">完成</span>
            </TableHead>
            <TableHead>任务</TableHead>
            {showLinks && <TableHead>关联记录</TableHead>}
            <TableHead>指派人</TableHead>
            <TableHead>到期日</TableHead>
            <TableHead>优先级</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>来源</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">操作</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.length === 0 && emptyState !== undefined ? (
            <TableRow>
              <TableCell colSpan={columnCount} className="p-0 whitespace-normal">
                {emptyState}
              </TableCell>
            </TableRow>
          ) : (
            tasks.map((task) => {
              const done = task.status === "done";
              const highlighted = highlightId === task.id || createdId === task.id;
              const busy = busyId === task.id;
              return (
                <TableRow
                  key={task.id}
                  data-testid="task-row"
                  data-id={task.id}
                  data-highlighted={highlighted ? "true" : undefined}
                  className={cn(done && "[&>td]:text-muted-foreground", highlighted && "bg-accent")}
                >
                  <TableCell className="w-9">
                    {/* label 把整格（36px，粗指针 44px）都变成勾选框的可点区，视觉仍是 20px */}
                    <label className="inline-flex size-9 cursor-pointer items-center justify-center max-md:size-11">
                      <Checkbox
                        aria-label={done ? `取消完成：${task.title}` : `完成：${task.title}`}
                        checked={done}
                        disabled={busy}
                        className="size-5 rounded-md"
                        onCheckedChange={(checked) => void toggleDone(task, checked === true)}
                      />
                    </label>
                  </TableCell>
                  <TableCell className="max-w-[280px] whitespace-normal">
                    <Button
                      variant="link"
                      className={cn(
                        "h-auto max-w-full justify-start p-0 text-left font-medium whitespace-normal",
                        done && "font-normal text-muted-foreground line-through",
                      )}
                      onClick={() => onOpen(task)}
                    >
                      {task.title}
                    </Button>
                    {createdId === task.id && (
                      <span className="inline-flex items-center gap-1 text-[13px] font-normal text-muted-foreground">
                        <Check className="size-3.5" aria-hidden="true" />
                        已创建
                      </span>
                    )}
                  </TableCell>
                  {showLinks && (
                    <TableCell>
                      <LinkChips links={task.links} />
                    </TableCell>
                  )}
                  <TableCell>
                    <AssigneeCell assignee={task.assignee} className="max-w-[220px]" />
                  </TableCell>
                  <TableCell>
                    <DueCell due={task.due} status={task.status} />
                  </TableCell>
                  <TableCell>
                    <PriorityCell priority={task.priority} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={task.status} />
                  </TableCell>
                  <TableCell>
                    <SourceCell source={task.source} />
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`更多操作：${task.title}`}
                          disabled={busy}
                          className="text-muted-foreground max-md:size-11"
                        >
                          <Ellipsis aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {task.status !== "done" && (
                          <DropdownMenuItem
                            onSelect={() =>
                              setStatus(
                                task,
                                task.status === "in_progress" ? "not_started" : "in_progress",
                              )
                            }
                          >
                            {task.status === "in_progress" ? "标记为未开始" : "标记为进行中"}
                          </DropdownMenuItem>
                        )}
                        {task.status === "done" && (
                          <DropdownMenuItem onSelect={() => setStatus(task, "not_started")}>
                            标记为未开始
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(task)}>
                          <Trash2 aria-hidden="true" />
                          删除任务
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
      <DeleteTaskDialog
        open={deleting !== null}
        task={deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        onDeleted={(id) => {
          deletedViaMenu.current = id;
          onTaskChanged(null, id);
        }}
        onCloseAutoFocus={(event) => {
          if (deletedViaMenu.current === null) return;
          deletedViaMenu.current = null;
          event.preventDefault();
          const nextMenu = containerRef.current?.querySelector<HTMLButtonElement>(
            '[data-testid="task-row"] button[aria-label^="更多操作"]',
          );
          (nextMenu ?? containerRef.current)?.focus();
        }}
      />
    </div>
  );
}
