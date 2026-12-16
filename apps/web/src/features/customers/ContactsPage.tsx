import { useCallback, useMemo, useRef, useState, type MouseEvent } from "react";
import { useNavigate } from "react-router";
import { Plus, SearchX, User } from "lucide-react";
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
import { useTransient } from "@/features/organizations/useTransient";
import { useDocumentTitle } from "@/lib/document-title";
import { ContactRow } from "./ContactRow";
import { CreateContactDialog } from "./CreateContactDialog";
import { ListCard, ListEmpty, ListPage, ListSkeleton, LoadFailure, SearchBox } from "./ListPage";
import { sortContacts, useListSort, type ContactSortKey } from "./lib/sort";
import { SortableHead } from "./SortableHead";
import type { Contact } from "./schema";
import { useCompanies } from "./useCompanies";
import { useContacts } from "./useContacts";

/** 新建成功的行短暂标记「已创建」的时间。 */
const CREATED_MS = 4000;
const SKELETON_ROWS = 4;
const EMPTY: Contact[] = [];

/**
 * 联系人列表（plan B7）：与客户列表同一个壳。列：姓名 / 职位 / 所属公司 / 邮箱 / 电话；
 * 姓名、所属公司可排，默认姓名升序。新建联系人的所属公司是可搜下拉，选项来自全部公司。
 */
export function ContactsPage() {
  useDocumentTitle("联系人 · Aguila");
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const { sort, toggle } = useListSort<ContactSortKey>("name");
  const { state, retry, setRows } = useContacts({ query });
  const companies = useCompanies("");
  const [flash, setFlash] = useState<{ id: string; token: number } | null>(null);
  const flashToken = useRef(0);
  const [createdId, markCreated] = useTransient<string>(CREATED_MS);
  const [createOpen, setCreateOpen] = useState(false);
  // 每次打开换 key：对话框里的表单状态随实例重置
  const [session, setSession] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);

  const rows = state.status === "ready" ? state.rows : EMPTY;
  const contacts = useMemo(() => sortContacts(rows, sort), [rows, sort]);
  const searching = query.trim() !== "";
  const noRows = state.status === "ready" && contacts.length === 0;
  const showEmpty = noRows && !searching;
  const showNoResults = noRows && searching;

  const openCreate = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    setSession((n) => n + 1);
    setCreateOpen(true);
  }, []);

  function handleCreated(contact: Contact) {
    setRows((prev) => [...prev, contact]);
    flashToken.current += 1;
    setFlash({ id: contact.id, token: flashToken.current });
    markCreated(contact.id);
  }

  return (
    <ListPage
      titleId="contacts-title"
      title="联系人"
      aside={
        showEmpty ? undefined : (
          <>
            <SearchBox
              value={query}
              onChange={setQuery}
              label="搜索联系人"
              placeholder="按姓名、邮箱或公司名搜索"
            />
            <Button ref={createButton} aria-haspopup="dialog" onClick={openCreate}>
              <Plus aria-hidden="true" />
              新建联系人
            </Button>
          </>
        )
      }
    >
      {state.status === "error" && (
        <Card className="gap-0 py-0">
          <CardContent className="p-4">
            <LoadFailure message={state.message} onRetry={retry} />
          </CardContent>
        </Card>
      )}
      {showEmpty && (
        <Card className="gap-0 py-0">
          <CardContent className="p-0">
            <ListEmpty
              icon={<User className="size-5.5" aria-hidden="true" />}
              title="还没有联系人"
              description="在公司记录页里添加，或在这里直接新建。"
              action={
                <Button aria-haspopup="dialog" onClick={openCreate}>
                  <Plus aria-hidden="true" />
                  新建联系人
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}
      {showNoResults && (
        <Card className="gap-0 py-0">
          <CardContent className="p-0">
            <ListEmpty
              icon={<SearchX className="size-5.5" aria-hidden="true" />}
              title="没有匹配的联系人"
              action={
                <Button variant="outline" onClick={() => setQuery("")}>
                  清除搜索
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}
      {(state.status === "loading" || (state.status === "ready" && contacts.length > 0)) && (
        <ListCard
          busy={state.status !== "ready" || state.busy}
          loading={state.status === "loading"}
        >
          <Table>
            <TableCaption className="sr-only">联系人列表</TableCaption>
            <TableHeader>
              <TableRow>
                <SortableHead label="姓名" sortKey="name" sort={sort} onSort={toggle} />
                <TableHead>职位</TableHead>
                <SortableHead label="所属公司" sortKey="company" sort={sort} onSort={toggle} />
                <TableHead>邮箱</TableHead>
                <TableHead>电话</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.status === "loading" && (
                <ListSkeleton rows={SKELETON_ROWS} columns={5} round />
              )}
              {state.status === "ready" &&
                contacts.map((contact) => (
                  <ContactRow
                    key={contact.id}
                    contact={contact}
                    variant="full"
                    flashToken={flash?.id === contact.id ? flash.token : 0}
                    created={createdId === contact.id}
                    onOpen={(id) => navigate(`/contacts/${id}`)}
                  />
                ))}
            </TableBody>
          </Table>
        </ListCard>
      )}
      <CreateContactDialog
        key={session}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={handleCreated}
        companies={companies.state.status === "ready" ? companies.state.rows : null}
        companiesError={
          companies.state.status === "error"
            ? { message: companies.state.message, onRetry: companies.retry }
            : null
        }
        opener={opener}
        fallbackFocus={createButton}
      />
    </ListPage>
  );
}
