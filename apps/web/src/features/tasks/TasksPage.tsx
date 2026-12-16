import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { useSearchParams } from "react-router";
import { CalendarClock, ListTodo, Plus, SearchX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ListCard, ListEmpty, LoadFailure } from "@/features/customers/ListPage";
import { usePeople } from "@/features/customers/usePeople";
import { useSpaceSession } from "@/features/auth/useSession";
import { useDocumentTitle } from "@/lib/document-title";
import { publicId } from "@/lib/public-id";
import { applyTask, bucketOf, removeTask } from "./lib/list";
import {
  ASSIGNEE_ASSISTANT,
  ASSIGNEE_NONE,
  ASSIGNEE_REMOVED,
  STATUS_LABELS,
  TASK_STATUSES,
  type Task,
  type TaskCounts,
  type TaskStatus,
} from "./schema";
import { CreateTaskDialog } from "./CreateTaskDialog";
import { TaskDetailSheet } from "./TaskDetailSheet";
import { TaskTable } from "./TaskTable";
import { useTasks } from "./useTasks";

type TabKey = "due" | "all";
type StatusFilter = TaskStatus | "all";

const SKELETON_ROWS = 5;
const EMPTY_TASKS: Task[] = [];

function countFor(counts: TaskCounts, status: StatusFilter): number {
  switch (status) {
    case "all":
      return counts.all;
    case "done":
      return counts.done;
    case "in_progress":
      return counts.inProgress;
    case "not_started":
      return counts.notStarted;
  }
}

/** 无结果说明：「没有「{状态}」且指派给{指派人}的任务。」（只写实际用到的条件）。 */
function noResultsDescription(
  status: StatusFilter,
  assignee: string,
  assigneeName: string,
): string {
  const parts: string[] = [];
  if (status !== "all") parts.push(`「${STATUS_LABELS[status]}」`);
  if (assignee !== "all" && assigneeName !== "") parts.push(`指派给${assigneeName}`);
  if (parts.length === 0) return "当前筛选条件下没有任务。";
  if (status !== "all" && assignee !== "all") {
    return `没有${parts[0]}且${parts[1]}的任务。`;
  }
  if (status !== "all") return `没有${parts[0]}的任务。`;
  return `没有${parts[0]}的任务。`;
}

/**
 * 任务列表页（`/tasks`，AGI-5）：页签「到期」占位 /「全部 n」；「全部」内 = 状态分段（带计数）+
 * 指派人下拉 + 任务表（九列）。`?tab=` 控制页签，`?task=` 控制详情面板；筛选状态在组件内。
 */
export function TasksPage() {
  useDocumentTitle("任务 · Aguila");
  const [searchParams, setSearchParams] = useSearchParams();
  const session = useSpaceSession();
  const tab: TabKey = searchParams.get("tab") === "due" ? "due" : "all";
  const taskParam = searchParams.get("task");
  // 格式不对的 task 参数不打接口（否则会请求 /api/tasks/<垃圾> 得到 400）
  const openTaskId =
    taskParam !== null && publicId("tsk").safeParse(taskParam).success ? taskParam : null;
  const [status, setStatus] = useState<StatusFilter>("all");
  const [assignee, setAssignee] = useState("all");

  const { state, retry, setList } = useTasks({
    status: status === "all" ? "" : status,
    assignee: assignee === "all" ? "" : assignee,
  });
  const people = usePeople();
  const directory = people.state.status === "ready" ? people.state.data : null;
  const currentUserId = session?.user.id;

  const [createOpen, setCreateOpen] = useState(false);
  // 每次打开换 key：对话框里的表单状态随实例重置
  const [sessionKey, setSessionKey] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const [flashId, setFlashId] = useState<string | null>(null);

  // 新任务插进当前筛选的列表后，短暂高亮那一行
  useEffect(() => {
    if (flashId === null) return;
    const timer = window.setTimeout(() => setFlashId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [flashId]);

  const setParam = useCallback(
    (key: string, value: string | null) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      });
    },
    [setSearchParams],
  );

  const data = state.status === "ready" ? state.data : null;
  const rows = data?.tasks ?? EMPTY_TASKS;
  const emptySpace = data !== null && data.counts.all === 0;
  const noResults = data !== null && data.counts.all > 0 && rows.length === 0;

  const assigneeName = (() => {
    if (assignee === ASSIGNEE_ASSISTANT) return "助理";
    if (assignee === ASSIGNEE_NONE) return "未指派";
    if (assignee === ASSIGNEE_REMOVED) return "已移出成员";
    if (assignee === "all") return "";
    const person = directory?.find((entry) => entry.id === assignee);
    return person?.email ?? "成员";
  })();

  function openCreate(event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget;
    setSessionKey((n) => n + 1);
    setCreateOpen(true);
  }

  /** 变更后的行是否仍匹配当前筛选（状态 + 指派人桶）。 */
  function matchesFilter(task: Task): boolean {
    if (status !== "all" && task.status !== status) return false;
    return assignee === "all" || bucketOf(task) === assignee;
  }

  function handleCreated(task: Task) {
    // 匹配当前筛选才就地插入（新行高亮 +「已创建」）；计数与候选项以服务端为准，静默重拉
    if (state.status === "ready" && matchesFilter(task)) setList(applyTask(state.data, task));
    setFlashId(task.id);
    retry();
  }

  function handleTaskChanged(next: Task | null, prevId: string) {
    if (state.status === "ready") {
      // 不再匹配筛选的行（如筛选「进行中」时勾选完成）立刻移出；删除同理
      const keep = next !== null && matchesFilter(next);
      setList(keep ? applyTask(state.data, next) : removeTask(state.data, prevId));
    }
    // 计数 / 指派人候选以服务端为准：就地更新后静默重拉（保留上一批行，只标 busy）
    retry();
  }

  function openDetail(task: Task) {
    setParam("task", task.id);
  }

  function clearFilters() {
    setStatus("all");
    setAssignee("all");
  }

  const facets = data?.facets ?? null;
  const memberOptions = (() => {
    if (!facets) return [];
    const fromDirectory = facets.memberIds.flatMap((id) => {
      const person = directory?.find((entry) => entry.id === id);
      return person ? [person] : [];
    });
    const missing = facets.memberIds.filter(
      (id) => !fromDirectory.some((person) => person.id === id),
    );
    return [...fromDirectory, ...missing.map((id) => ({ id, email: "成员" }))].sort((a, b) =>
      a.email < b.email ? -1 : a.email > b.email ? 1 : 0,
    );
  })();

  const showHeaderCreate = data === null || data.counts.all > 0;

  return (
    <>
      <section className="flex flex-col gap-3">
        <header className="flex min-h-12 flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-semibold">任务</h1>
          {showHeaderCreate && (
            <Button ref={createButton} aria-haspopup="dialog" onClick={openCreate}>
              <Plus aria-hidden="true" />
              新建任务
            </Button>
          )}
        </header>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value === "due" || value === "all") {
              setParam("tab", value === "all" ? null : value);
            }
          }}
          className="gap-4"
        >
          <TabsList variant="line">
            <TabsTrigger value="due">到期</TabsTrigger>
            <TabsTrigger value="all">
              全部
              {data !== null && data.counts.all > 0 && (
                <Badge
                  variant="secondary"
                  aria-label={`${data.counts.all} 条`}
                  className="h-5 min-w-5 gap-0 px-1.5"
                >
                  {data.counts.all}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="due">
            <Card className="gap-0 py-0">
              <CardContent className="p-0">
                <ListEmpty
                  icon={<CalendarClock className="size-5.5" aria-hidden="true" />}
                  title="暂无到期任务"
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="all" className="flex flex-col gap-3">
            {state.status === "error" && (
              <Card className="gap-0 py-0">
                <CardContent className="p-4">
                  <LoadFailure message={state.message} onRetry={retry} />
                </CardContent>
              </Card>
            )}

            {state.status === "loading" && (
              <Card className="gap-0 py-0">
                <CardContent className="p-4" role="status" aria-busy="true" aria-label="加载中">
                  <div className="flex flex-col gap-3">
                    {Array.from({ length: SKELETON_ROWS }, (_, index) => (
                      <Skeleton key={index} className="h-10 w-full" />
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {data !== null && !emptySpace && (
              <div className="flex flex-wrap items-center gap-3">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  aria-label="按状态筛选"
                  value={status}
                  onValueChange={(value) => {
                    if (value !== "") setStatus(value as StatusFilter);
                  }}
                >
                  <ToggleGroupItem value="all" className="text-[13px] data-[state=on]:bg-accent">
                    全部
                    <span className="text-xs font-normal opacity-85" aria-hidden="true">
                      {countFor(data.counts, "all")}
                    </span>
                  </ToggleGroupItem>
                  {TASK_STATUSES.map((item) => (
                    <ToggleGroupItem
                      key={item}
                      value={item}
                      className="text-[13px] data-[state=on]:bg-accent"
                    >
                      {STATUS_LABELS[item]}
                      <span className="text-xs font-normal opacity-85" aria-hidden="true">
                        {countFor(data.counts, item)}
                      </span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <div className="flex items-center gap-2">
                  <span className="text-[13px] text-muted-foreground">指派人</span>
                  <Select value={assignee} onValueChange={setAssignee}>
                    <SelectTrigger
                      aria-label="按指派人筛选"
                      className="w-60 data-[size=default]:h-9"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部指派人</SelectItem>
                      <SelectGroup>
                        <SelectLabel>成员</SelectLabel>
                        {memberOptions.map((person) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.email}
                            {person.id === currentUserId && (
                              <span className="text-muted-foreground">（你）</span>
                            )}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                      {(facets?.assistant || facets?.unassigned || facets?.removed) && (
                        <SelectGroup>
                          <SelectLabel>其他</SelectLabel>
                          {facets?.assistant && (
                            <SelectItem value={ASSIGNEE_ASSISTANT}>助理</SelectItem>
                          )}
                          {facets?.unassigned && (
                            <SelectItem value={ASSIGNEE_NONE}>未指派</SelectItem>
                          )}
                          {facets?.removed && (
                            <SelectItem value={ASSIGNEE_REMOVED}>已移出成员</SelectItem>
                          )}
                        </SelectGroup>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {emptySpace && (
              <Card className="gap-0 py-0">
                <CardContent className="p-0">
                  <ListEmpty
                    icon={<ListTodo className="size-5.5" aria-hidden="true" />}
                    title="还没有任务"
                    description="在客户记录页里建，或在这里直接新建。"
                    action={
                      <Button aria-haspopup="dialog" onClick={openCreate}>
                        <Plus aria-hidden="true" />
                        新建任务
                      </Button>
                    }
                  />
                </CardContent>
              </Card>
            )}

            {noResults && (
              <Card className="gap-0 py-0">
                <CardContent className="p-0">
                  <ListEmpty
                    icon={<SearchX className="size-5.5" aria-hidden="true" />}
                    title="没有匹配的任务"
                    description={noResultsDescription(status, assignee, assigneeName)}
                    action={
                      <Button variant="outline" onClick={clearFilters}>
                        清除筛选
                      </Button>
                    }
                  />
                </CardContent>
              </Card>
            )}

            {data !== null && rows.length > 0 && (
              <ListCard busy={state.status === "ready" && state.busy}>
                <TaskTable
                  tasks={rows}
                  showLinks
                  onOpen={openDetail}
                  onTaskChanged={handleTaskChanged}
                  createdId={flashId}
                />
              </ListCard>
            )}
          </TabsContent>
        </Tabs>
      </section>

      <CreateTaskDialog
        key={sessionKey}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={handleCreated}
        people={directory}
        peopleLoading={people.state.status === "loading"}
        currentUserId={currentUserId}
        opener={opener}
        fallbackFocus={createButton}
      />

      <TaskDetailSheet
        taskId={openTaskId}
        onOpenChange={(open) => {
          if (!open) setParam("task", null);
        }}
        onChanged={handleTaskChanged}
        people={directory}
        currentUserId={currentUserId}
      />
    </>
  );
}
