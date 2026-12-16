import { useCallback, useMemo, useRef, useState, type MouseEvent } from "react";
import { useNavigate } from "react-router";
import { Building2, Plus, SearchX } from "lucide-react";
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
import { useNextDue, type NextDueItem } from "@/features/tasks";
import { useTransient } from "@/features/organizations/useTransient";
import { useDocumentTitle } from "@/lib/document-title";
import { CompanyRow } from "./CompanyRow";
import { CreateCompanyDialog } from "./CreateCompanyDialog";
import { ListCard, ListEmpty, ListPage, ListSkeleton, LoadFailure, SearchBox } from "./ListPage";
import { sortCompanies, useListSort, type CompanySortKey } from "./lib/sort";
import { SortableHead } from "./SortableHead";
import type { Company } from "./schema";
import { useCompanies } from "./useCompanies";
import { usePeople } from "./usePeople";

/** 新建成功的行短暂标记「已创建」的时间。 */
const CREATED_MS = 4000;
const SKELETON_ROWS = 4;
const EMPTY: Company[] = [];

/**
 * 客户列表（plan B4）：页头 = 标题 + 搜索（250ms 防抖）+「新建公司」；表格按名称拼音默认升序，
 * 列头可排（只在内存里）；新建成功把返回的公司插进列表并高亮 +「已创建」。
 * 空态时页头只留标题，入口放进空态里；有搜索词没有结果给「清除搜索」。
 */
export function CustomersPage() {
  useDocumentTitle("客户 · Aguila");
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const { sort, toggle } = useListSort<CompanySortKey>("name");
  const { state, retry, setRows } = useCompanies(query);
  const people = usePeople();
  const companyIds = useMemo(
    () => (state.status === "ready" ? state.rows.map((row) => row.id) : []),
    [state],
  );
  const nextDue = useNextDue(companyIds);
  const nextDueFor = (id: string): NextDueItem | null => nextDue.items[id] ?? null;
  const [flash, setFlash] = useState<{ id: string; token: number } | null>(null);
  const flashToken = useRef(0);
  const [createdId, markCreated] = useTransient<string>(CREATED_MS);
  const [createOpen, setCreateOpen] = useState(false);
  // 每次打开换 key：对话框里的表单状态随实例重置
  const [session, setSession] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);

  const rows = state.status === "ready" ? state.rows : EMPTY;
  const companies = useMemo(() => sortCompanies(rows, sort), [rows, sort]);
  const searching = query.trim() !== "";
  const noRows = state.status === "ready" && companies.length === 0;
  const showEmpty = noRows && !searching;
  const showNoResults = noRows && searching;

  const openCreate = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    setSession((n) => n + 1);
    setCreateOpen(true);
  }, []);

  function handleCreated(company: Company) {
    setRows((prev) => [...prev, company]);
    flashToken.current += 1;
    setFlash({ id: company.id, token: flashToken.current });
    markCreated(company.id);
  }

  return (
    <ListPage
      titleId="customers-title"
      title="客户"
      aside={
        showEmpty ? undefined : (
          <>
            <SearchBox
              value={query}
              onChange={setQuery}
              label="搜索客户"
              placeholder="按名称搜索"
            />
            <Button ref={createButton} aria-haspopup="dialog" onClick={openCreate}>
              <Plus aria-hidden="true" />
              新建公司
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
              icon={<Building2 className="size-5.5" aria-hidden="true" />}
              title="还没有客户，先建一家"
              description="只需填名称，域名和负责人可以以后再补。"
              action={
                <Button aria-haspopup="dialog" onClick={openCreate}>
                  <Plus aria-hidden="true" />
                  新建公司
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
              title="没有匹配的客户"
              action={
                <Button variant="outline" onClick={() => setQuery("")}>
                  清除搜索
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}
      {(state.status === "loading" || (state.status === "ready" && companies.length > 0)) && (
        <ListCard
          busy={state.status !== "ready" || state.busy}
          loading={state.status === "loading"}
        >
          <Table>
            <TableCaption className="sr-only">客户列表</TableCaption>
            <TableHeader>
              <TableRow>
                <SortableHead label="名称" sortKey="name" sort={sort} onSort={toggle} />
                <SortableHead label="负责人" sortKey="owner" sort={sort} onSort={toggle} />
                <TableHead>下一个到期任务</TableHead>
                <SortableHead
                  label="最近活动时间"
                  sortKey="lastActivityAt"
                  sort={sort}
                  onSort={toggle}
                />
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.status === "loading" && <ListSkeleton rows={SKELETON_ROWS} columns={4} />}
              {state.status === "ready" &&
                companies.map((company) => (
                  <CompanyRow
                    key={company.id}
                    company={company}
                    flashToken={flash?.id === company.id ? flash.token : 0}
                    created={createdId === company.id}
                    onOpen={(id) => navigate(`/customers/${id}`)}
                    nextDue={nextDueFor(company.id)}
                    nextDueReady={nextDue.ready}
                    onLocateTask={(companyId, taskId) =>
                      navigate(`/customers/${companyId}?tab=tasks&locate=${taskId}`)
                    }
                  />
                ))}
            </TableBody>
          </Table>
        </ListCard>
      )}
      <CreateCompanyDialog
        key={session}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={handleCreated}
        people={people.state.status === "ready" ? people.state.data : null}
        opener={opener}
        fallbackFocus={createButton}
      />
    </ListPage>
  );
}
