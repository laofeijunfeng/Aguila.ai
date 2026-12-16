import type { MouseEvent } from "react";
import { History, ListTodo, Paperclip, Plus, User } from "lucide-react";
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
import { sortContacts } from "./lib/sort";
import type { ListState } from "./useRemote";
import { ContactRow } from "./ContactRow";
import { ListCard, ListEmpty, ListSkeleton, LoadFailure } from "./ListPage";
import type { Company, Contact } from "./schema";

interface CompanyTabsProps {
  company: Company;
  contacts: ListState<Contact>;
  onRetryContacts: () => void;
  /** 右上常驻的「添加联系人」：对话框关闭后焦点回到这里。 */
  addButtonRef: React.RefObject<HTMLButtonElement | null>;
  /** 两个「添加联系人」共用的打开动作：记下点的是哪个按钮。 */
  onAddContact: (event: MouseEvent<HTMLButtonElement>) => void;
  /** 新建成功的联系人：行高亮 + 短暂「已创建」。 */
  flashTokenFor: (id: string) => number;
  onOpenContact: (id: string) => void;
}

const EMPTY: Contact[] = [];

/**
 * 公司记录页的四个 tab（plan B6）：联系人 / 任务 / 活动 / 文件，不因内容为空而隐藏。
 * 联系人计数用 Badge secondary，只在列表长度 > 0 时显示；计数与内容都来自同一个联系人列表。
 * 任务、活动、文件本期是占位：显示原因（AGI-5 / AGI-7 / AGI-12 接上后替换）。
 */
export function CompanyTabs({
  company,
  contacts,
  onRetryContacts,
  addButtonRef,
  onAddContact,
  flashTokenFor,
  onOpenContact,
}: CompanyTabsProps) {
  const rows =
    contacts.status === "ready" ? sortContacts(contacts.rows, { key: "name", dir: "asc" }) : EMPTY;
  const count = rows.length;

  return (
    <Tabs defaultValue="contacts" className="mt-5 gap-4">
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
        <TabsTrigger value="tasks">任务</TabsTrigger>
        <TabsTrigger value="activity">活动</TabsTrigger>
        <TabsTrigger value="files">文件</TabsTrigger>
      </TabsList>

      <TabsContent value="contacts" className="flex flex-col gap-3">
        <div className="flex justify-end">
          <Button
            ref={addButtonRef}
            variant="outline"
            size="sm"
            className="max-md:h-11"
            aria-haspopup="dialog"
            onClick={onAddContact}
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
        <Card className="gap-0 py-0">
          <CardContent className="p-0">
            <ListEmpty
              icon={<ListTodo className="size-5.5" aria-hidden="true" />}
              title="暂无任务"
            />
          </CardContent>
        </Card>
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
