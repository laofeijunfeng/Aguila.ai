import { useCallback, useRef, useState, type MouseEvent } from "react";
import { useParams, useSearchParams } from "react-router";
import { History } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CreateTaskDialog,
  NextDueTask,
  RecordTasksTab,
  TaskDetailSheet,
  applyTask,
  removeTask,
  useNextDue,
  useTasks,
  type Task,
} from "@/features/tasks";
import { useSpaceSession } from "@/features/auth/useSession";
import { useDocumentTitle } from "@/lib/document-title";
import { EMAIL_PATTERN } from "@/lib/email";
import { initialOf } from "@/lib/initial";
import { publicId } from "@/lib/public-id";
import { toastError } from "@/lib/toast";
import { updateContact } from "./api";
import { InlineCompanySelect } from "./InlineCompanySelect";
import { InlineTextAttribute } from "./InlineTextAttribute";
import { Dash, ListEmpty, LoadFailure } from "./ListPage";
import { RecordHeader, RecordHeaderSkeleton } from "./RecordHeader";
import { RecordNotFound } from "./RecordNotFound";
import {
  type Company,
  JOB_TITLE_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PHONE_MAX_LENGTH,
  type UpdateContactInput,
} from "./schema";
import { useCompanies } from "./useCompanies";
import { useContact } from "./useContact";
import { usePeople } from "./usePeople";

const CUSTOMERS_CRUMB = { label: "客户", to: "/customers" };
const NO_COMPANIES: Company[] = [];
const TAB_VALUES = ["activity", "tasks"] as const;

/**
 * 联系人记录页（plan B7）：面包屑「客户 › {公司名} › {姓名}」（无公司时「客户 › {姓名}」）+ 48px 头像 + 姓名
 * （行内改）+ 属性行（所属公司 / 职位 / 邮箱 / 电话 / 下一个到期任务）+「活动」「任务」tab（AGI-5 接入）。
 * 所有编辑成功后就地更新 +「已保存」，失败 Toast「无法保存修改」并保留输入。
 */
export function ContactRecordPage() {
  const { contactId = "" } = useParams();
  // 格式不对的 id 不发请求，直接按「不存在」处理
  if (!publicId("ctc").safeParse(contactId).success) return <ContactNotFound />;
  return <ContactRecord contactId={contactId} />;
}

function ContactNotFound() {
  useDocumentTitle("客户 · Aguila");
  return <RecordNotFound title="找不到这个联系人" backTo="/contacts" backLabel="返回联系人列表" />;
}

function ContactRecord({ contactId }: { contactId: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const session = useSpaceSession();
  const { state, retry, setData } = useContact(contactId);
  const companies = useCompanies("");
  const people = usePeople();
  const tasks = useTasks({ record: contactId });
  const [tasksVersion, setTasksVersion] = useState(0);
  const nextDue = useNextDue([contactId], tasksVersion);
  const directory = people.state.status === "ready" ? people.state.data : null;
  const currentUserId = session?.user.id;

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
  // 联系人头部只取直接关联的任务，定位一定能命中：切 tab 高亮即可
  const locateParam = searchParams.get("locate");
  const locateId =
    locateParam !== null && publicId("tsk").safeParse(locateParam).success ? locateParam : null;
  const tabParam = searchParams.get("tab");
  const tab = TAB_VALUES.includes(tabParam as (typeof TAB_VALUES)[number])
    ? (tabParam as string)
    : "activity";

  const current = state.status === "ready" ? state.data : null;
  useDocumentTitle(
    current === null
      ? "客户 · Aguila"
      : current.company === null
        ? `${current.name} · 联系人 · Aguila`
        : `${current.name} · ${current.company.name} · Aguila`,
  );

  const patch = useCallback(
    (body: UpdateContactInput) => updateContact(contactId, body).then((next) => setData(next)),
    [contactId, setData],
  );
  const reportSaveFailure = useCallback(() => toastError("无法保存修改", "请稍后重试。"), []);
  // 公司列表还在加载时所属公司不能改：下拉里一个选项都没有
  const companyRows = companies.state.status === "ready" ? companies.state.rows : NO_COMPANIES;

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
    return <RecordHeaderSkeleton parents={[CUSTOMERS_CRUMB]} attributes={5} />;
  }
  if (state.status === "notFound") return <ContactNotFound />;
  if (state.status === "error") {
    return (
      <div className="p-4">
        <LoadFailure message={state.message} onRetry={retry} />
      </div>
    );
  }
  const contact = state.data;
  const parents = [
    CUSTOMERS_CRUMB,
    ...(contact.company === null
      ? []
      : [{ label: contact.company.name, to: `/customers/${contact.company.id}` }]),
  ];
  const nextDueItem = nextDue.items[contact.id] ?? null;
  const taskCount = tasks.state.status === "ready" ? tasks.state.data.tasks.length : 0;

  return (
    <section className="flex flex-col">
      <RecordHeader
        parents={parents}
        current={contact.name}
        title={
          <>
            <Avatar className="size-12" aria-hidden="true">
              <AvatarFallback className="text-base font-medium">
                {initialOf(contact.name)}
              </AvatarFallback>
            </Avatar>
            <InlineTextAttribute
              id="contact-name"
              label="姓名"
              value={contact.name}
              onSave={(name) => patch({ name })}
              display={<h1 className="text-2xl font-semibold">{contact.name}</h1>}
              editLabel="编辑姓名"
              emptyMessage="姓名不能为空"
              onError={reportSaveFailure}
              maxLength={NAME_MAX_LENGTH}
            />
          </>
        }
        attributes={[
          {
            label: "所属公司",
            value: (
              <InlineCompanySelect
                company={contact.company}
                companies={companyRows}
                companiesLoading={companies.state.status === "loading"}
                companiesError={companies.state.status === "error" ? companies.state.message : null}
                onSave={(companyId) => patch({ companyId })}
              />
            ),
          },
          {
            label: "职位",
            value: (
              <InlineTextAttribute
                id="contact-job-title"
                label="职位"
                value={contact.jobTitle}
                onSave={(jobTitle) => patch({ jobTitle })}
                display={contact.jobTitle === "" ? <Dash /> : contact.jobTitle}
                editLabel="编辑职位"
                onError={reportSaveFailure}
                maxLength={JOB_TITLE_MAX_LENGTH}
              />
            ),
          },
          {
            label: "邮箱",
            value: (
              <InlineTextAttribute
                id="contact-email"
                label="邮箱"
                type="email"
                value={contact.email}
                onSave={(email) => patch({ email })}
                display={
                  contact.email === "" ? (
                    <Dash />
                  ) : (
                    <a href={`mailto:${contact.email}`}>{contact.email}</a>
                  )
                }
                editLabel="编辑邮箱"
                validation={{
                  isValid: (value) => EMAIL_PATTERN.test(value),
                  message: "邮箱格式不正确",
                }}
                onError={reportSaveFailure}
              />
            ),
          },
          {
            label: "电话",
            value: (
              <InlineTextAttribute
                id="contact-phone"
                label="电话"
                type="tel"
                value={contact.phone}
                onSave={(phone) => patch({ phone })}
                display={
                  contact.phone === "" ? (
                    <Dash />
                  ) : (
                    <a href={`tel:${contact.phone}`}>{contact.phone}</a>
                  )
                }
                editLabel="编辑电话"
                onError={reportSaveFailure}
                maxLength={PHONE_MAX_LENGTH}
              />
            ),
          },
          {
            label: "下一个到期任务",
            value: <NextDueTask item={nextDueItem} ready={nextDue.ready} onLocate={locateTask} />,
          },
        ]}
      />
      <Tabs
        value={tab}
        onValueChange={(value) => setParams({ tab: value === "activity" ? null : value })}
        className="mt-5 gap-4"
      >
        <TabsList variant="line">
          <TabsTrigger value="activity">活动</TabsTrigger>
          <TabsTrigger value="tasks">
            任务
            {taskCount > 0 && (
              <Badge
                variant="secondary"
                aria-label={`${taskCount} 个任务`}
                className="h-5 min-w-5 gap-0 px-1.5"
              >
                {taskCount}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="activity">
          <Card className="gap-0 py-0">
            <CardContent className="p-0">
              <ListEmpty
                icon={<History className="size-5.5" aria-hidden="true" />}
                title="暂无活动"
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="tasks">
          <RecordTasksTab
            state={tasks.state}
            onRetry={tasks.retry}
            onOpenTask={openTask}
            onTaskChanged={handleTaskChanged}
            highlightId={locateId}
            createdId={taskFlashId}
            onCreateClick={openCreateTask}
            createButtonRef={taskButton}
          />
        </TabsContent>
      </Tabs>
      <CreateTaskDialog
        key={taskSession}
        open={taskOpen}
        onOpenChange={setTaskOpen}
        onCreated={handleTaskCreated}
        people={directory}
        peopleLoading={people.state.status === "loading"}
        currentUserId={currentUserId}
        initialLinks={[{ type: "contact", id: contact.id }]}
        initialLinkLabels={{ [`contact:${contact.id}`]: contact.name }}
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
