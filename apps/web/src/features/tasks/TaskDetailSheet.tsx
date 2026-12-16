import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, CircleAlert, Pencil, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Person } from "@/features/customers/schema";
import { formatFullTime } from "@/features/customers/lib/time";
import { dismissToast, toastError, toastSuccess } from "@/lib/toast";
import { updateTask } from "./api";
import { AssigneeSelect } from "./AssigneeSelect";
import { DeleteTaskDialog } from "./DeleteTaskDialog";
import { DueDatePicker, DueDateWarning } from "./DueDatePicker";
import { RecordLinkPicker } from "./RecordLinkPicker";
import {
  ASSIGNEE_ASSISTANT,
  ASSIGNEE_NONE,
  NOTES_MAX_LENGTH,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TITLE_MAX_LENGTH,
  type AssigneeInput,
  type Task,
  type TaskDue,
  type TaskLinkRef,
  type TaskPriority,
  type TaskStatus,
  type UpdateTaskInput,
} from "./schema";
import { AssigneeCell, DueCell, SourceCell, StatusBadge } from "./TaskCells";
import { useTask } from "./useTask";

interface TaskDetailSheetProps {
  taskId: string | null;
  onOpenChange: (open: boolean) => void;
  onChanged: (task: Task | null, prevId: string) => void;
  people: Person[] | null;
  currentUserId?: string;
  /** 面板关闭后焦点去哪（如删除后回到「新建任务」）；不传交给 Radix 默认处理。 */
  onCloseAutoFocus?: ComponentProps<typeof SheetContent>["onCloseAutoFocus"];
}

/** 「12月14日」：头部副行里的创建日期（本地时区）。 */
function formatMonthDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function assigneeToValue(task: Task): string {
  if (task.assignee === null) return ASSIGNEE_NONE;
  if (task.assignee.kind === "assistant") return ASSIGNEE_ASSISTANT;
  return task.assignee.user.id;
}

function assigneeToInput(value: string): AssigneeInput {
  if (value === ASSIGNEE_ASSISTANT) return { kind: "assistant" };
  if (value === ASSIGNEE_NONE) return null;
  return { kind: "member", userId: value };
}

interface InlineTitleProps {
  value: string;
  /** 面板打开时焦点落到标题（tabIndex=-1，不进 Tab 序）。 */
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  onSave: (title: string) => Promise<void>;
  disabled?: boolean;
  /** 进入 / 退出编辑态时上报（Sheet 据此让 Esc 只取消编辑）。 */
  onEditingChange?: (editing: boolean) => void;
}

/** 头部可编辑标题：铅笔「编辑标题」，Enter 保存 Esc 取消；失败行内提示并保留输入。 */
function InlineTitle({
  value,
  headingRef,
  onSave,
  disabled = false,
  onEditingChange,
}: InlineTitleProps) {
  const [editing, setEditingState] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function setEditing(next: boolean) {
    setEditingState(next);
    onEditingChange?.(next);
  }

  function start() {
    setDraft(value);
    setError(null);
    setSaved(false);
    setEditing(true);
  }

  async function submit() {
    const title = draft.trim();
    if (title === "" || saving) return;
    if (title === value) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(title);
      setEditing(false);
      setSaved(true);
    } catch {
      setError("保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="flex min-h-8 items-center gap-2">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-lg leading-tight font-semibold outline-none"
        >
          {value}
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="编辑标题"
          disabled={disabled}
          className="text-muted-foreground max-md:size-11"
          onClick={start}
        >
          <Pencil aria-hidden="true" />
        </Button>
        {saved && (
          <span className="inline-flex items-center gap-1 text-[13px] text-muted-foreground">
            <Check className="size-3.5" aria-hidden="true" />
            已保存
          </span>
        )}
      </div>
    );
  }

  const message = error ?? (draft.trim() === "" ? "请填写标题" : null);
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex items-center gap-2">
        <Input
          value={draft}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          maxLength={TITLE_MAX_LENGTH}
          disabled={saving}
          aria-label="标题"
          aria-invalid={message ? true : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (message === null) void submit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              if (!saving) setEditing(false);
            }
          }}
          className="h-10"
        />
        <Button size="sm" disabled={saving || message !== null} onClick={() => void submit()}>
          {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {saving ? "保存中…" : "保存"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={() => {
            setEditing(false);
            setError(null);
          }}
        >
          取消
        </Button>
      </div>
      {message && (
        <FieldError className="flex items-center gap-1.5 text-[13px]">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {message}
        </FieldError>
      )}
    </div>
  );
}

interface InlineNotesProps {
  value: string;
  onSave: (notes: string) => Promise<void>;
  disabled?: boolean;
  onEditingChange?: (editing: boolean) => void;
}

/** 备注：显示态 +「编辑」→ Textarea；Ctrl/Cmd + Enter 保存、Esc 取消。 */
function InlineNotes({ value, onSave, disabled = false, onEditingChange }: InlineNotesProps) {
  const [editing, setEditingState] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notesId = useId();

  function setEditing(next: boolean) {
    setEditingState(next);
    onEditingChange?.(next);
  }

  function start() {
    setDraft(value);
    setError(null);
    setEditing(true);
  }

  async function submit() {
    if (saving) return;
    if (draft === value) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
      setEditing(false);
    } catch {
      setError("保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="flex flex-col gap-1.5">
        <p
          className={
            value === ""
              ? "min-h-10 rounded-md border px-3 py-2 text-[13px] whitespace-pre-wrap text-muted-foreground"
              : "min-h-10 rounded-md border px-3 py-2 text-[13px] whitespace-pre-wrap"
          }
        >
          {value === "" ? "未填" : value}
        </p>
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="self-start px-0 max-md:h-11"
          onClick={start}
        >
          编辑
        </Button>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <Textarea
        id={notesId}
        value={draft}
        autoFocus
        maxLength={NOTES_MAX_LENGTH}
        disabled={saving}
        aria-label="备注"
        placeholder="补充说明"
        aria-invalid={error ? true : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void submit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (!saving) {
              setEditing(false);
              setError(null);
            }
          }
        }}
        className="min-h-24"
      />
      {error && (
        <FieldError className="flex items-center gap-1.5 text-[13px]">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </FieldError>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-[13px] text-muted-foreground">
          Ctrl + Enter 保存，Esc 取消
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={() => {
            setEditing(false);
            setError(null);
          }}
        >
          取消
        </Button>
        <Button size="sm" disabled={saving} onClick={() => void submit()}>
          {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {saving ? "保存中…" : "保存"}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_1fr] items-start gap-3 border-b py-2.5 last:border-b-0">
      <dt className="pt-1 text-[13px] text-muted-foreground">{label}</dt>
      <dd className="flex min-h-7 flex-wrap items-center gap-2">{children}</dd>
    </div>
  );
}

interface TaskPaneProps {
  task: Task;
  setTask: (task: Task) => void;
  onChanged: (task: Task | null, prevId: string) => void;
  people: Person[] | null;
  currentUserId?: string;
  onClose: () => void;
  onPickerOpenChange: (open: boolean) => void;
  onEditingChange: (editing: boolean) => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}

/**
 * 详情面板的内容（按任务 id 挂 key：换一条任务时编辑态自动重置）。
 * 所有编辑成功后就地更新并 onChanged，失败 Toast「保存失败，请稍后重试」并保留输入。
 */
function TaskPane({
  task,
  setTask,
  onChanged,
  people,
  currentUserId,
  onClose,
  onPickerOpenChange,
  onEditingChange,
  headingRef,
}: TaskPaneProps) {
  const [saving, setSaving] = useState(false);
  // 面板先于数据打开：任务回来后把焦点从「关闭」钮挪到标题
  useEffect(() => {
    headingRef.current?.focus();
  }, [task.id, headingRef]);
  const [editingDue, setEditingDue] = useState(false);
  const [editingAssignee, setEditingAssignee] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function patch(body: UpdateTaskInput): Promise<Task | null> {
    if (saving) return null;
    setSaving(true);
    try {
      const next = await updateTask(task.id, body);
      setTask(next);
      onChanged(next, task.id);
      return next;
    } catch {
      toastError("无法保存修改", "请稍后重试。");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(status: TaskStatus) {
    if (status === task.status || saving) return;
    const next = await patch({ status });
    if (next === null || status !== "done") return;
    const toastId = toastSuccess("已完成", task.title, {
      duration: 6000,
      action: {
        label: "撤销",
        onClick: () => {
          dismissToast(toastId);
          void updateTask(task.id, { status: "not_started" }).then(
            (undone) => {
              setTask(undone);
              onChanged(undone, task.id);
            },
            () => toastError("无法保存修改", "请稍后重试。"),
          );
        },
      },
    });
  }

  async function changeLinks(next: { link: TaskLinkRef; label: string }[]) {
    const existing = new Set(task.links.map((link) => `${link.type}:${link.id}`));
    const nextKeys = new Set(next.map((entry) => `${entry.link.type}:${entry.link.id}`));
    const add = next
      .map((entry) => entry.link)
      .filter((link) => !existing.has(`${link.type}:${link.id}`));
    const remove = task.links
      .map((link) => ({ type: link.type, id: link.id }))
      .filter((link) => !nextKeys.has(`${link.type}:${link.id}`));
    if (add.length === 0 && remove.length === 0) return;
    await patch({
      links: { ...(add.length > 0 ? { add } : {}), ...(remove.length > 0 ? { remove } : {}) },
    });
  }

  return (
    <>
      <div className="flex items-center justify-between pr-8">
        <StatusBadge status={task.status} />
      </div>
      <div className="mt-1.5">
        <InlineTitle
          headingRef={headingRef}
          value={task.title}
          disabled={saving}
          onEditingChange={onEditingChange}
          onSave={async (title) => {
            const next = await updateTask(task.id, { title });
            setTask(next);
            onChanged(next, task.id);
          }}
        />
      </div>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {task.links.length > 0 ? `${task.links[0]!.name} · ` : ""}
        {task.createdBy?.email ?? "—"}创建于 {formatMonthDay(task.createdAt)}
      </p>

      <dl className="mt-4">
        <Row label="状态">
          <Select
            value={task.status}
            onValueChange={(value) => void changeStatus(value as TaskStatus)}
            disabled={saving}
          >
            <SelectTrigger aria-label="状态" size="sm" className="h-9 min-w-32 max-md:h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TASK_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>

        <Row label="到期日">
          {editingDue ? (
            <div className="flex w-full flex-col gap-2">
              <DueDatePicker
                value={task.due}
                disabled={saving}
                onChange={(due: TaskDue | null) => {
                  void patch({ due }).then((next) => {
                    if (next !== null) setEditingDue(false);
                  });
                }}
              />
              <DueDateWarning due={task.due} />
              <Button
                size="sm"
                variant="ghost"
                className="self-start"
                onClick={() => setEditingDue(false)}
              >
                取消
              </Button>
            </div>
          ) : (
            <>
              <DueCell due={task.due} status={task.status} />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="修改到期日"
                disabled={saving}
                className="text-muted-foreground max-md:size-11"
                onClick={() => setEditingDue(true)}
              >
                <Pencil aria-hidden="true" />
              </Button>
            </>
          )}
        </Row>

        <Row label="优先级">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            aria-label="优先级"
            value={task.priority}
            disabled={saving}
            onValueChange={(value) => {
              if (value !== "" && value !== task.priority) {
                void patch({ priority: value as TaskPriority });
              }
            }}
          >
            {TASK_PRIORITIES.map((priority) => (
              <ToggleGroupItem
                key={priority}
                value={priority}
                className="text-[13px] data-[state=on]:bg-accent"
              >
                {priority === "high" && <ArrowUp aria-hidden="true" />}
                {priority === "low" && <ArrowDown aria-hidden="true" />}
                {PRIORITY_LABELS[priority]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Row>

        <Row label="指派人">
          {editingAssignee ? (
            <>
              <AssigneeSelect
                value={assigneeToValue(task)}
                people={people}
                currentUserId={currentUserId}
                disabled={saving}
                className="max-w-72"
                aria-label="指派人"
                removedUser={
                  task.assignee?.kind === "member" && task.assignee.user.removed
                    ? { id: task.assignee.user.id, email: task.assignee.user.email }
                    : null
                }
                onChange={(value) => {
                  void patch({ assignee: assigneeToInput(value) }).then((next) => {
                    if (next !== null) setEditingAssignee(false);
                  });
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() => setEditingAssignee(false)}
              >
                取消
              </Button>
            </>
          ) : (
            <>
              <AssigneeCell assignee={task.assignee} />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="改派"
                disabled={saving}
                className="text-muted-foreground max-md:size-11"
                onClick={() => setEditingAssignee(true)}
              >
                <Pencil aria-hidden="true" />
              </Button>
            </>
          )}
        </Row>

        <Row label="来源">
          <SourceCell source={task.source} />
          <span className="text-[13px] text-muted-foreground">创建后不变</span>
        </Row>

        <Row label="关联记录">
          <div className="w-full">
            <RecordLinkPicker
              links={task.links.map((link) => ({
                link: { type: link.type, id: link.id },
                label: link.name,
              }))}
              disabled={saving}
              onOpenChange={onPickerOpenChange}
              onChange={(next) => void changeLinks(next)}
            />
          </div>
        </Row>

        <Row label="备注">
          <div className="w-full">
            <InlineNotes
              value={task.notes}
              disabled={saving}
              onEditingChange={onEditingChange}
              onSave={async (notes) => {
                const next = await updateTask(task.id, { notes });
                setTask(next);
                onChanged(next, task.id);
              }}
            />
          </div>
        </Row>
      </dl>

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        <span>
          创建{" "}
          {task.createdBy === null
            ? "—"
            : `${task.createdBy.email} · ${formatFullTime(task.createdAt)}`}
        </span>
        <br />
        <span>
          完成{" "}
          {task.completedAt === null
            ? "—"
            : `${task.completedBy?.user?.email ?? "—"} · ${formatFullTime(task.completedAt)}`}
        </span>
        <br />
        <span>
          最后修改{" "}
          {task.updatedBy === null
            ? "—"
            : `${task.updatedBy.email} · ${formatFullTime(task.updatedAt)}`}
        </span>
      </p>

      <div className="mt-4 flex items-center border-t pt-4">
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive max-md:h-11"
          onClick={() => setDeleting(true)}
        >
          <Trash2 aria-hidden="true" />
          删除任务
        </Button>
      </div>

      <DeleteTaskDialog
        open={deleting}
        task={{ id: task.id, title: task.title }}
        onOpenChange={setDeleting}
        onDeleted={(id) => {
          setDeleting(false);
          onChanged(null, id);
          onClose();
        }}
      />
    </>
  );
}

/**
 * 任务详情面板（AGI-5 final-05）：右侧 480px Sheet，列表不动；头部 = 状态徽章 + 可编辑标题 + 关联与
 * 创建信息；字段行 = 状态 / 到期日 / 优先级 / 指派人 / 来源（只读）/ 关联记录 / 备注；底部「删除任务」。
 * 加载 / 404 / 失败在面板里给对应状态。
 */
export function TaskDetailSheet({
  taskId,
  onOpenChange,
  onChanged,
  people,
  currentUserId,
  onCloseAutoFocus,
}: TaskDetailSheetProps) {
  const { state, retry, setData } = useTask(taskId);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // 标题 / 备注正在行内编辑时，Esc 只取消编辑、不关面板
  const [inlineEditing, setInlineEditing] = useState(false);
  const task =
    state.status === "ready" && taskId !== null && state.data.id === taskId ? state.data : null;

  return (
    <Sheet open={taskId !== null} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 sm:max-w-[480px]"
        onEscapeKeyDown={(event) => {
          // 关联记录弹层开着时 Esc 只收弹层；标题 / 备注行内编辑时 Esc 只取消编辑
          if (pickerOpen || inlineEditing) event.preventDefault();
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>任务详情</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-5 pb-4">
          {state.status === "loading" && (
            <div role="status" aria-label="加载中" className="flex flex-col gap-4">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-64" />
              <div className="mt-2 grid gap-3">
                {Array.from({ length: 5 }, (_, index) => (
                  <Skeleton key={index} className="h-8 w-full" />
                ))}
              </div>
            </div>
          )}
          {state.status === "notFound" && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>找不到这条任务，它可能已被删除。</AlertDescription>
            </Alert>
          )}
          {state.status === "error" && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription className="flex items-center gap-2">
                <span>{state.message}</span>
                <Button size="sm" variant="outline" onClick={retry}>
                  重试
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {task !== null && (
            <TaskPane
              key={task.id}
              task={task}
              setTask={setData}
              onChanged={onChanged}
              people={people}
              currentUserId={currentUserId}
              onClose={() => onOpenChange(false)}
              onPickerOpenChange={setPickerOpen}
              onEditingChange={setInlineEditing}
              headingRef={headingRef}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
