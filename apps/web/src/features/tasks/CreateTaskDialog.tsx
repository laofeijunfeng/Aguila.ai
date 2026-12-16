import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { CircleAlert } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSpaceSession } from "@/features/auth/useSession";
import { FormDialog } from "@/features/customers/FormDialog";
import type { Person } from "@/features/customers/schema";
import { ApiError } from "@/lib/api";
import { toastError } from "@/lib/toast";
import { createTask } from "./api";
import { AssigneeSelect } from "./AssigneeSelect";
import { DueDatePicker, DueDateWarning } from "./DueDatePicker";
import { RecordLinkPicker } from "./RecordLinkPicker";
import {
  ASSIGNEE_ASSISTANT,
  ASSIGNEE_NONE,
  NOTES_MAX_LENGTH,
  PRIORITY_LABELS,
  TASK_PRIORITIES,
  TITLE_MAX_LENGTH,
  type AssigneeInput,
  type CreateTaskInput,
  type Task,
  type TaskDue,
  type TaskLinkRef,
  type TaskPriority,
} from "./schema";

type TaskField = "title" | "due" | "assignee" | "links" | "notes";

const TITLE_REQUIRED = "请填写标题";
const DUE_INVALID = "到期日格式不正确";
const ASSIGNEE_INVALID = "指派人必须是当前空间的成员";
const LINK_NOT_FOUND = "关联的记录不存在";

/** 400 的文案 → 就近显示在哪个字段下（服务端 details 为 null，只能按原话对）。 */
const FIELD_BY_MESSAGE: Record<string, TaskField> = {
  [TITLE_REQUIRED]: "title",
  "标题最多 200 个字符": "title",
  [DUE_INVALID]: "due",
  [ASSIGNEE_INVALID]: "assignee",
  [LINK_NOT_FOUND]: "links",
  "备注最多 2000 个字符": "notes",
};

/** 文案可能调整时用错误码兜底。 */
const FIELD_BY_CODE: Record<string, TaskField> = {
  ASSIGNEE_NOT_MEMBER: "assignee",
  LINKED_RECORD_NOT_FOUND: "links",
};

interface LinkSelection {
  link: TaskLinkRef;
  label: string;
}

interface CreateTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 新建成功：把接口返回的任务交给调用方插入。 */
  onCreated: (task: Task) => void;
  /** 成员目录；null = 还在加载 / 加载失败。 */
  people: Person[] | null;
  peopleLoading?: boolean;
  /** 当前用户 id（不传时从空间会话里取）。 */
  currentUserId?: string;
  /** 预填的关联记录（如从记录页打开时带入当前记录）。 */
  initialLinks?: TaskLinkRef[];
  /** 预填关联记录的名字：`${type}:${id}` 或 id → 名称。 */
  initialLinkLabels?: Record<string, string>;
  /** 打开对话框的按钮：关闭后焦点回到这里。 */
  opener: RefObject<HTMLElement | null>;
  /** 打开它的按钮已不在（空态按钮随列表变化卸载）时，焦点回到这里。 */
  fallbackFocus: RefObject<HTMLElement | null>;
}

function initialLabelFor(link: TaskLinkRef, labels: Record<string, string> | undefined): string {
  if (!labels) return "";
  return labels[`${link.type}:${link.id}`] ?? labels[link.id] ?? "";
}

function assigneeToInput(value: string): AssigneeInput {
  if (value === ASSIGNEE_ASSISTANT) return { kind: "assistant" };
  if (value === ASSIGNEE_NONE) return null;
  return { kind: "member", userId: value };
}

interface TaskFormProps {
  onCreated: (task: Task) => void;
  people: Person[] | null;
  currentUserId?: string;
  initialLinks: TaskLinkRef[];
  initialLinkLabels?: Record<string, string>;
  opener: RefObject<HTMLElement | null>;
  fallbackFocus: RefObject<HTMLElement | null>;
}

/**
 * 新建任务的表单（只在对话框打开时挂载，关闭即丢弃输入：每次打开都是空表单）。
 * 只需填标题；到期日 / 优先级 / 指派人 / 关联记录 / 备注选填。
 * 标题纯空白时 FieldError「请填写标题」并禁用主按钮；提交中「新建中…」+ 全部禁用；
 * 失败保留输入，400 字段文案就近显示，其余 Toast「无法新建任务」。
 */
function TaskForm({
  onCreated,
  people,
  currentUserId,
  initialLinks,
  initialLinkLabels,
  opener,
  fallbackFocus,
}: TaskFormProps) {
  const formId = useId();
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [due, setDue] = useState<TaskDue | null>(null);
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [links, setLinks] = useState<LinkSelection[]>(() =>
    initialLinks.map((link) => ({ link, label: initialLabelFor(link, initialLinkLabels) })),
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<TaskField, string>>>({});
  const [pickerOpen, setPickerOpen] = useState(false);

  // 默认指派人 = 当前用户（目录里没有这个人时退回「未指派」）
  const [assignee, setAssignee] = useState<string>(() =>
    currentUserId !== undefined && people !== null && people.some((p) => p.id === currentUserId)
      ? currentUserId
      : ASSIGNEE_NONE,
  );

  const trimmedTitle = title.trim();
  const titleError =
    serverErrors.title ?? (titleTouched && trimmedTitle === "" ? TITLE_REQUIRED : null);
  const dueError = serverErrors.due ?? null;
  const assigneeError = serverErrors.assignee ?? null;
  const linksError = serverErrors.links ?? null;
  const notesError = serverErrors.notes ?? null;
  const canSubmit = trimmedTitle !== "" && !submitting;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setServerErrors({});
    const input: CreateTaskInput = {
      title: trimmedTitle,
      ...(due === null ? {} : { due: { date: due.date, time: due.time } }),
      priority,
      assignee: assigneeToInput(assignee),
      ...(links.length > 0 ? { links: links.map((entry) => entry.link) } : {}),
      ...(notes === "" ? {} : { notes }),
    };
    try {
      const task = await createTask(input);
      onCreated(task);
    } catch (cause) {
      const message = cause instanceof ApiError && cause.status === 400 ? cause.message : undefined;
      const code = cause instanceof ApiError ? cause.code : undefined;
      const field =
        (message !== undefined ? FIELD_BY_MESSAGE[message] : undefined) ??
        (code !== undefined ? FIELD_BY_CODE[code] : undefined);
      if (field !== undefined && message !== undefined) {
        setServerErrors({ [field]: message });
      } else {
        toastError("无法新建任务", "请稍后重试。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const ids = {
    title: `${formId}-title`,
    due: `${formId}-due`,
    priority: `${formId}-priority`,
    assignee: `${formId}-assignee`,
    links: `${formId}-links`,
    notes: `${formId}-notes`,
  };
  const hint = "text-xs font-normal text-muted-foreground";
  const errorClass = "flex items-center gap-1.5 text-[13px]";

  function renderError(message: string | null, errorId: string) {
    if (!message) return null;
    return (
      <FieldError id={errorId} className={errorClass}>
        <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
        {message}
      </FieldError>
    );
  }

  return (
    <FormDialog
      title="新建任务"
      description="只需填标题，其余可以以后再补。"
      submitting={submitting}
      submitDisabled={!canSubmit}
      submitLabel="新建任务"
      busyLabel="新建中…"
      onSubmit={(event) => void onSubmit(event)}
      initialFocus={titleInput}
      opener={opener}
      fallbackFocus={fallbackFocus}
      escapeBlocked={pickerOpen}
    >
      <FieldGroup className="gap-4">
        <Field data-invalid={titleError ? true : undefined}>
          <FieldLabel htmlFor={ids.title}>标题</FieldLabel>
          <Input
            ref={titleInput}
            id={ids.title}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setTitleTouched(true);
            }}
            placeholder="例如：明天给星河智造回访"
            autoComplete="off"
            maxLength={TITLE_MAX_LENGTH}
            disabled={submitting}
            aria-invalid={titleError ? true : undefined}
            aria-describedby={titleError ? `${ids.title}-error` : undefined}
          />
          {renderError(titleError, `${ids.title}-error`)}
        </Field>

        <Field data-invalid={dueError ? true : undefined}>
          <FieldLabel htmlFor={ids.due}>
            到期日<span className={hint}>选填</span>
          </FieldLabel>
          <DueDatePicker id={ids.due} value={due} onChange={setDue} disabled={submitting} />
          {renderError(dueError, `${ids.due}-error`)}
          <DueDateWarning due={due} />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel id={`${ids.priority}-label`}>
              优先级<span className={hint}>选填</span>
            </FieldLabel>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-labelledby={`${ids.priority}-label`}
              value={priority}
              onValueChange={(value) => {
                if (value !== "") setPriority(value as TaskPriority);
              }}
              disabled={submitting}
              className="w-full"
            >
              {TASK_PRIORITIES.map((item) => (
                <ToggleGroupItem
                  key={item}
                  value={item}
                  className="flex-1 text-[13px] data-[state=on]:bg-accent"
                >
                  {PRIORITY_LABELS[item]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
          <Field data-invalid={assigneeError ? true : undefined}>
            <FieldLabel htmlFor={ids.assignee}>
              指派人<span className={hint}>选填</span>
            </FieldLabel>
            <AssigneeSelect
              id={ids.assignee}
              value={assignee}
              onChange={setAssignee}
              people={people}
              currentUserId={currentUserId}
              disabled={submitting}
            />
            {renderError(assigneeError, `${ids.assignee}-error`)}
          </Field>
        </div>

        <Field data-invalid={linksError ? true : undefined}>
          <FieldLabel htmlFor={ids.links}>
            关联记录<span className={hint}>选填，可多条</span>
          </FieldLabel>
          <RecordLinkPicker
            id={ids.links}
            links={links}
            onChange={setLinks}
            onOpenChange={setPickerOpen}
            disabled={submitting}
          />
          {renderError(linksError, `${ids.links}-error`)}
        </Field>

        <Field data-invalid={notesError ? true : undefined}>
          <FieldLabel htmlFor={ids.notes}>
            备注<span className={hint}>选填</span>
          </FieldLabel>
          <Textarea
            id={ids.notes}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="补充说明"
            rows={3}
            maxLength={NOTES_MAX_LENGTH}
            disabled={submitting}
            aria-invalid={notesError ? true : undefined}
            aria-describedby={notesError ? `${ids.notes}-error` : undefined}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                if (canSubmit) event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {renderError(notesError, `${ids.notes}-error`)}
        </Field>
      </FieldGroup>
    </FormDialog>
  );
}

/**
 * 新建任务对话框（AGI-5 final-02 / final-03）：表单只在打开时挂载，关闭即丢弃输入；
 * 成功关闭并交给调用方插入；取消 / Esc / 点遮罩关闭（下拉打开时 Esc 只收下拉）。
 */
export function CreateTaskDialog({
  open,
  onOpenChange,
  onCreated,
  people,
  peopleLoading = false,
  currentUserId: currentUserIdProp,
  initialLinks = [],
  initialLinkLabels,
  opener,
  fallbackFocus,
}: CreateTaskDialogProps) {
  const session = useSpaceSession();
  const currentUserId = currentUserIdProp ?? session?.user.id;
  // 目录还在加载时先只列当前用户，保证默认指派人能显示出来
  const directory = peopleLoading ? (session ? [session.user] : null) : people;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <TaskForm
          onCreated={(task) => {
            onCreated(task);
            onOpenChange(false);
          }}
          people={directory}
          currentUserId={currentUserId}
          initialLinks={initialLinks}
          initialLinkLabels={initialLinkLabels}
          opener={opener}
          fallbackFocus={fallbackFocus}
        />
      )}
    </Dialog>
  );
}
