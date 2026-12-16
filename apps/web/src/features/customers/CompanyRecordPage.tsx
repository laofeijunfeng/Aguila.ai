import { useCallback, useRef, useState, type MouseEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { ExternalLink } from "lucide-react";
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
import { usePeople } from "./usePeople";

const CUSTOMERS_CRUMB = { label: "客户", to: "/customers" };

/**
 * 公司记录页（plan B6）：面包屑「客户 › {公司名}」+ 标题（行内改名）+ 属性行（域名 / 负责人 / 下一个到期任务）
 * + 备注 + 四个 tab。公司与联系人列表并行拉；404 或网址里的 id 格式不对 → 整页「找不到这家公司」。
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
  const { state, retry, setData } = useCompany(companyId);
  const contacts = useContacts({ companyId });
  const people = usePeople();
  const [flash, setFlash] = useState<{ id: string; token: number } | null>(null);
  const flashToken = useRef(0);
  const [addOpen, setAddOpen] = useState(false);
  // 每次打开换 key：对话框里的表单状态随实例重置
  const [session, setSession] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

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

  const openAdd = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    setSession((n) => n + 1);
    setAddOpen(true);
  }, []);

  function handleContactCreated(contact: Contact) {
    contacts.setRows((prev) => [...prev, contact]);
    flashToken.current += 1;
    setFlash({ id: contact.id, token: flashToken.current });
    refreshCompany();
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
  const company = state.data;

  return (
    <section className="flex flex-col">
      <RecordHeader
        parents={[CUSTOMERS_CRUMB]}
        current={company.name}
        title={
          <InlineTextAttribute
            id="company-name"
            label="名称"
            value={company.name}
            onSave={(name) => patch({ name })}
            display={<h1 className="text-2xl font-semibold">{company.name}</h1>}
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
                value={company.domain}
                onSave={(domain) => patch({ domain })}
                display={
                  company.domain === "" ? (
                    <span className="text-muted-foreground">未填</span>
                  ) : (
                    <a
                      href={companyUrl(company.domain)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1"
                    >
                      {company.domain}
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
                owner={company.owner}
                people={people.state.status === "ready" ? people.state.data : null}
                peopleLoading={people.state.status === "loading"}
                peopleError={people.state.status === "error" ? people.state.message : null}
                onSave={(ownerUserId) => patch({ ownerUserId })}
              />
            ),
          },
          { label: "下一个到期任务", value: <span className="text-muted-foreground">无待办</span> },
        ]}
      >
        <NotesEditor value={company.notes} onSave={(notes) => patch({ notes })} />
      </RecordHeader>
      <CompanyTabs
        company={company}
        contacts={contacts.state}
        onRetryContacts={contacts.retry}
        addButtonRef={addButton}
        onAddContact={openAdd}
        flashTokenFor={(id) => (flash?.id === id ? flash.token : 0)}
        onOpenContact={(id) => navigate(`/contacts/${id}`)}
      />
      <CreateContactDialog
        key={session}
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreated={handleContactCreated}
        company={{ id: company.id, name: company.name, domain: company.domain }}
        opener={opener}
        fallbackFocus={addButton}
      />
    </section>
  );
}
