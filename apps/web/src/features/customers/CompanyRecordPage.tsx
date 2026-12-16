import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { ExternalLink } from "lucide-react";
import {
  CreateTaskDialog,
  NextDueTask,
  TaskDetailSheet,
  applyTask,
  removeTask,
  useNextDue,
  useTasks,
  type Task,
  type TaskLinkRef,
} from "@/features/tasks";
import { useSpaceSession } from "@/features/auth/useSession";
import { usePeople } from "@/features/customers/usePeople";
import { useDocumentTitle } from "@/lib/document-title";
import { publicId } from "@/lib/public-id";
import { fetchCompany, updateCompany } from "./api";
import { CompanyTabs } from "./CompanyTabs";
import { CreateContactDialog } from "./CreateContactDialog";
import { InlineOwnerSelect } from "./InlineOwnerSelect";
import { InlineTextAttribute } from "./InlineTextAttribute";
import { LoadFailure } from "./ListPage";
import { NotesEditor } from "./NotesEditor";
import { RecordHeader, RecordHeaderSkeleton } from "./RecordHeader";
import { RecordNotFound } from "./RecordNotFound";
import { companyUrl, isValidDomain } from "./lib/domain";
import { type Contact, type UpdateCompanyInput, NAME_MAX_LENGTH } from "./schema";
import { useCompany } from "./useCompany";
import { useContacts } from "./useContacts";

const CUSTOMERS_CRUMB = { label: "客户", to: "/customers" };
const TAB_VALUES = ["contacts", "tasks", "activity", "files"] as const;

/**
 * 公司记录页（plan B6）：面包屑「客户 › {公司名}」+ 标题（行内改名）+ 属性行（域名 / 负责人 / 下一个到期任务）
 * + 备注 + 四个 tab。公司与联系人列表并行拉；404 或网址里的 id 格式不对 → 整页「找不到这家公司」。
 * 「任务」tab（AGI-5）与头部「下一个到期任务」由 features/tasks 提供；`?tab=tasks&task=tsk_…` 可深链。
 */
export function CompanyRecordPage() {
  const { companyId = "" } = useParams();
  // 格式不对的 id 不发请求，直接按「不存在」处理
  if (!publicId("cmp").safeParse(companyId).success) return <CompanyNotFound />;
  return <CompanyRecord companyId={companyId} />;
}

function CompanyNotFound() {
  useDocumentTitle("客户 · Aguila");
  return (
    <RecordNotFound
      title="找不到这家公司"
      description="它不在这个空间里。"
      backTo="/customers"
      backLabel="返回客户列表"
    />
  );
}

function CompanyRecord({ companyId }: { companyId: string }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const session = useSpaceSession();
  const { state, retry, setData } = useCompany(companyId);
  const contacts = useContacts({ companyId });
  const people = usePeople();
  const tasks = useTasks({ record: companyId });
  const [tasksVersion, setTasksVersion] = useState(0);
  const nextDue = useNextDue([companyId], tasksVersion);
  const directory = people.state.status === "ready" ? people.state.data : null;
  const currentUserId = session?.user.id;

  const [flash, setFlash] = useState<{ id: string; token: number } | null>(null);
  const flashToken = useRef(0);
  const [addOpen, setAddOpen] = useState(false);
  // 每次打开换 key：对话框里的表单状态随实例重置
  const [sessionKey, setSessionKey] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  const [taskOpen, setTaskOpen] = useState(false);
  const [taskSession, setTaskSession] = useState(0);
  const taskOpener = useRef<HTMLElement | null>(null);
  const taskButton = useRef<HTMLButtonElement>(null);
  const [taskFlashId, setTaskFlashId] = useState<string | null>(null);
  // 面板里删除任务后：关闭时把焦点交回「新建任务」（被删那一行已不在）
  const deletedInSheet = useRef<string | null>(null);

  const taskParam = searchParams.get("task");
  const openTaskId =
    taskParam !== null && publicId("tsk").safeParse(taskParam).success ? taskParam : null;
  // 定位参数：只切到任务 tab 并高亮这一行（Q7=A）；任务不直接关联当前记录时再转成详情
  const locateParam = searchParams.get("locate");
  const locateId =
    locateParam !== null && publicId("tsk").safeParse(locateParam).success ? locateParam : null;
  const tabParam = searchParams.get("tab");
  const tab = TAB_VALUES.includes(tabParam as (typeof TAB_VALUES)[number])
    ? (tabParam as string)
    : "contacts";
  const directTaskIds =
    tasks.state.status === "ready" ? tasks.state.data.tasks.map((task) => task.id) : null;

  const currentName = state.status === "ready" ? state.data.name : null;
  useDocumentTitle(currentName === null ? "客户 · Aguila" : `${currentName} · 客户 · Aguila`);

  const patch = useCallback(
    (body: UpdateCompanyInput) => updateCompany(companyId, body).then((next) => setData(next)),
    [companyId, setData],
  );
  // 新建联系人后公司的最近活动时间变了：后台重拉一次，不打扰头部
  const refreshCompany = useCallback(() => {
    fetchCompany(companyId).then(setData, () => {});
  }, [companyId, setData]);

  /** 一次写多个参数：连续两次 setSearchParams 会拿到过期的 prev，后一次会把前一次盖掉。 */
  const setParams = useCallback(
    (changes: Record<string, string | null>) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      });
    },
    [setSearchParams],
  );
  useEffect(() => {
    if (locateId === null || directTaskIds === null) return;
    if (directTaskIds.includes(locateId)) return;
    // 只挂在联系人上：公司任务 tab 里没有这一行，改为打开详情面板
    setParams({ locate: null, task: locateId });
  }, [locateId, directTaskIds, setParams]);

  const openAdd = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    setSessionKey((n) => n + 1);
    setAddOpen(true);
  }, []);

  function handleContactCreated(contact: Contact) {
    contacts.setRows((prev) => [...prev, contact]);
    flashToken.current += 1;
    setFlash({ id: contact.id, token: flashToken.current });
    refreshCompany();
  }

  const company = state.status === "ready" ? state.data : null;
  const companyLink = useMemo<TaskLinkRef[]>(
    () => (company === null ? [] : [{ type: "company", id: company.id }]),
    [company],
  );
  const companyLinkLabels = useMemo(
    () => (company === null ? {} : { [`company:${company.id}`]: company.name }),
    [company],
  );

  function openCreateTask(event: MouseEvent<HTMLButtonElement>) {
    taskOpener.current = event.currentTarget;
    setTaskSession((n) => n + 1);
    setTaskOpen(true);
  }

  function handleTaskCreated(task: Task) {
    if (tasks.state.status === "ready") {
      tasks.setList(applyTask(tasks.state.data, task));
    }
    setTaskFlashId(task.id);
    setTasksVersion((n) => n + 1);
    // 新建成功后新行短暂高亮并很快清除
    window.setTimeout(() => setTaskFlashId(null), 4000);
    // 从记录页打开时可能把预填的当前记录移掉了：范围以服务端为准，静默重拉
    tasks.retry();
  }

  function handleTaskChanged(next: Task | null, prevId: string) {
    if (tasks.state.status === "ready") {
      tasks.setList(
        next === null ? removeTask(tasks.state.data, prevId) : applyTask(tasks.state.data, next),
      );
    }
    setTasksVersion((n) => n + 1);
    // 详情面板里解除了与当前记录的关联：任务 tab 的范围以服务端为准，静默重拉
    tasks.retry();
    if (next === null) {
      // 详情面板自己会关闭并写一次 URL（onOpenChange），这里不再写 task 参数，避免同一 tick 两次写 URL
      if (openTaskId === prevId) deletedInSheet.current = prevId;
      // 定位高亮的那条被删（行尾菜单）：清掉 locate 参数即可，没有第二次写
      if (locateId === prevId) setParams({ locate: null });
    }
  }

  function locateTask(taskId: string) {
    setParams({ tab: "tasks", locate: taskId, task: null });
  }

  function openTask(task: Task) {
    setParams({ task: task.id, locate: null });
  }

  if (state.status === "loading") {
    return <RecordHeaderSkeleton parents={[CUSTOMERS_CRUMB]} attributes={3} />;
  }
  if (state.status === "notFound") return <CompanyNotFound />;
  if (state.status === "error") {
    return (
      <div className="p-4">
        <LoadFailure message={state.message} onRetry={retry} />
      </div>
    );
  }
  const loadedCompany = state.data;
  const nextDueItem = nextDue.items[loadedCompany.id] ?? null;

  return (
    <section className="flex flex-col">
      <RecordHeader
        parents={[CUSTOMERS_CRUMB]}
        current={loadedCompany.name}
        title={
          <InlineTextAttribute
            id="company-name"
            label="名称"
            value={loadedCompany.name}
            onSave={(name) => patch({ name })}
            display={<h1 className="text-2xl font-semibold">{loadedCompany.name}</h1>}
            editLabel="编辑名称"
            emptyMessage="公司名称不能为空"
            maxLength={NAME_MAX_LENGTH}
          />
        }
        attributes={[
          {
            label: "域名",
            value: (
              <InlineTextAttribute
                id="company-domain"
                label="域名"
                value={loadedCompany.domain}
                onSave={(domain) => patch({ domain })}
                display={
                  loadedCompany.domain === "" ? (
                    <span className="text-muted-foreground">未填</span>
                  ) : (
                    <a
                      href={companyUrl(loadedCompany.domain)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1"
                    >
                      {loadedCompany.domain}
                      <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    </a>
                  )
                }
                editLabel="编辑域名"
                validation={{ isValid: isValidDomain, message: "域名格式不正确，例如 example.com" }}
                maxLength={253}
              />
            ),
          },
          {
            label: "负责人",
            value: (
              <InlineOwnerSelect
                owner={loadedCompany.owner}
                people={directory}
                peopleLoading={people.state.status === "loading"}
                peopleError={people.state.status === "error" ? people.state.message : null}
                onSave={(ownerUserId) => patch({ ownerUserId })}
              />
            ),
          },
          {
            label: "下一个到期任务",
            value: <NextDueTask item={nextDueItem} ready={nextDue.ready} onLocate={locateTask} />,
          },
        ]}
      >
        <NotesEditor value={loadedCompany.notes} onSave={(notes) => patch({ notes })} />
      </RecordHeader>
      <CompanyTabs
        company={loadedCompany}
        contacts={contacts.state}
        onRetryContacts={contacts.retry}
        tab={tab}
        onTabChange={(value) => setParams({ tab: value === "contacts" ? null : value })}
        addButtonRef={addButton}
        onAddContact={openAdd}
        flashTokenFor={(id) => (flash?.id === id ? flash.token : 0)}
        onOpenContact={(id) => navigate(`/contacts/${id}`)}
        tasks={tasks.state}
        onRetryTasks={tasks.retry}
        onOpenTask={openTask}
        onTaskChanged={handleTaskChanged}
        highlightTaskId={locateId}
        createdTaskId={taskFlashId}
        onCreateTask={openCreateTask}
        taskButtonRef={taskButton}
      />
      <CreateContactDialog
        key={sessionKey}
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreated={handleContactCreated}
        company={{ id: loadedCompany.id, name: loadedCompany.name, domain: loadedCompany.domain }}
        opener={opener}
        fallbackFocus={addButton}
      />
      <CreateTaskDialog
        key={taskSession}
        open={taskOpen}
        onOpenChange={setTaskOpen}
        onCreated={handleTaskCreated}
        people={directory}
        peopleLoading={people.state.status === "loading"}
        currentUserId={currentUserId}
        initialLinks={companyLink}
        initialLinkLabels={companyLinkLabels}
        opener={taskOpener}
        fallbackFocus={taskButton}
      />
      <TaskDetailSheet
        taskId={openTaskId}
        onOpenChange={(open) => {
          if (!open) setParams({ task: null });
        }}
        onCloseAutoFocus={(event) => {
          if (deletedInSheet.current === null) return;
          event.preventDefault();
          deletedInSheet.current = null;
          // 空态里的「新建任务」与此刻的右上按钮共用同一个 ref，等它挂载完再聚焦
          window.setTimeout(() => taskButton.current?.focus(), 0);
        }}
        onChanged={handleTaskChanged}
        people={directory}
        currentUserId={currentUserId}
      />
    </section>
  );
}
