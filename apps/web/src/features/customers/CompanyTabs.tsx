import type { MouseEvent, RefObject } from "react";
import { History, Paperclip, Plus, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RecordTasksTab, type Task, type TasksState } from "@/features/tasks";
import { sortContacts } from "./lib/sort";
import type { ListState } from "./useRemote";
import { ContactRow } from "./ContactRow";
import { ListCard, ListEmpty, ListSkeleton, LoadFailure } from "./ListPage";
import type { Company, Contact } from "./schema";

interface CompanyTabsProps {
  company: Company;
  contacts: ListState<Contact>;
  onRetryContacts: () => void;
  /** 当前页签：由页面层用 URL `?tab=` 控制（「下一个到期任务」定位要跨路由切过来）。 */
  tab: string;
  onTabChange: (value: string) => void;
  /** 右上常驻的「添加联系人」：对话框关闭后焦点回到这里。 */
  addButtonRef: RefObject<HTMLButtonElement | null>;
  /** 两个「添加联系人」共用的打开动作：记下点的是哪个按钮。 */
  onAddContact: (event: MouseEvent<HTMLButtonElement>) => void;
  /** 新建成功的联系人：行高亮 + 短暂「已创建」。 */
  flashTokenFor: (id: string) => number;
  onOpenContact: (id: string) => void;
  /** 任务 tab：页面层的 useTasks({ record }) 状态与回调。 */
  tasks: TasksState;
  onRetryTasks: () => void;
  onOpenTask: (task: Task) => void;
  onTaskChanged: (next: Task | null, prevId: string) => void;
  highlightTaskId: string | null;
  /** 刚建好的任务行：行内「已创建」。 */
  createdTaskId: string | null;
  onCreateTask: (event: MouseEvent<HTMLButtonElement>) => void;
  taskButtonRef: RefObject<HTMLButtonElement | null>;
}

const EMPTY: Contact[] = [];

/**
 * 公司记录页的四个 tab（plan B6）：联系人 / 任务 / 活动 / 文件，不因内容为空而隐藏。
 * 联系人计数用 Badge secondary，只在列表长度 > 0 时显示；任务计数同款，来自 useTasks({ record })。
 * 活动、文件本期是占位：显示原因（AGI-7 / AGI-12 接上后替换）。
 */
export function CompanyTabs({
  company,
  contacts,
  onRetryContacts,
  tab,
  onTabChange,
  addButtonRef,
  onAddContact,
  flashTokenFor,
  onOpenContact,
  tasks,
  onRetryTasks,
  onOpenTask,
  onTaskChanged,
  highlightTaskId,
  createdTaskId,
  onCreateTask,
  taskButtonRef,
}: CompanyTabsProps) {
  const rows =
    contacts.status === "ready" ? sortContacts(contacts.rows, { key: "name", dir: "asc" }) : EMPTY;
  const count = rows.length;
  const taskCount = tasks.status === "ready" ? tasks.data.tasks.length : 0;

  return (
    <Tabs value={tab} onValueChange={onTabChange} className="mt-5 gap-4">
      <TabsList variant="line">
        <TabsTrigger value="contacts">
          联系人
          {count > 0 && (
            <Badge
              variant="secondary"
              aria-label={`${count} 个联系人`}
              className="h-5 min-w-5 gap-0 px-1.5"
            >
              {count}
            </Badge>
          )}
        </TabsTrigger>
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
        <TabsTrigger value="activity">活动</TabsTrigger>
        <TabsTrigger value="files">文件</TabsTrigger>
      </TabsList>

      <TabsContent value="contacts" className="flex flex-col gap-3">
        <div className="flex justify-end">
          <Button
            ref={addButtonRef}
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            onClick={onAddContact}
            className="max-md:h-11"
          >
            <Plus aria-hidden="true" />
            添加联系人
          </Button>
        </div>
        {contacts.status === "error" && (
          <Card className="gap-0 py-0">
            <CardContent className="p-4">
              <LoadFailure message={contacts.message} onRetry={onRetryContacts} />
            </CardContent>
          </Card>
        )}
        {(contacts.status === "loading" || rows.length > 0) && (
          <ListCard
            busy={contacts.status !== "ready" || contacts.busy}
            loading={contacts.status === "loading"}
          >
            <Table>
              <TableCaption className="sr-only">{company.name}的联系人</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>姓名</TableHead>
                  <TableHead>职位</TableHead>
                  <TableHead>邮箱</TableHead>
                  <TableHead>电话</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.status === "loading" && <ListSkeleton rows={3} columns={4} round />}
                {rows.map((contact) => (
                  <ContactRow
                    key={contact.id}
                    contact={contact}
                    variant="compact"
                    flashToken={flashTokenFor(contact.id)}
                    onOpen={onOpenContact}
                  />
                ))}
              </TableBody>
            </Table>
          </ListCard>
        )}
        {contacts.status === "ready" && rows.length === 0 && (
          <Card className="gap-0 py-0">
            <CardContent className="p-0">
              {/* 空态里再放一个入口，离空态说明更近；右上那个常驻，是对话框关闭后的焦点落点 */}
              <ListEmpty
                icon={<User className="size-5.5" aria-hidden="true" />}
                title="还没有联系人"
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    aria-haspopup="dialog"
                    onClick={onAddContact}
                    className="max-md:h-11"
                  >
                    <Plus aria-hidden="true" />
                    添加联系人
                  </Button>
                }
              />
            </CardContent>
          </Card>
        )}
      </TabsContent>

      <TabsContent value="tasks">
        <RecordTasksTab
          state={tasks}
          onRetry={onRetryTasks}
          onOpenTask={onOpenTask}
          onTaskChanged={onTaskChanged}
          highlightId={highlightTaskId}
          createdId={createdTaskId}
          onCreateClick={onCreateTask}
          createButtonRef={taskButtonRef}
        />
      </TabsContent>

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

      <TabsContent value="files">
        <Card className="gap-0 py-0">
          <CardContent className="p-0">
            <ListEmpty
              icon={<Paperclip className="size-5.5" aria-hidden="true" />}
              title="暂无文件"
            />
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
