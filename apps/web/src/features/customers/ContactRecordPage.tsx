import { useCallback } from "react";
import { useParams } from "react-router";
import { History } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

const CUSTOMERS_CRUMB = { label: "客户", to: "/customers" };
const NO_COMPANIES: Company[] = [];

/**
 * 联系人记录页（plan B7）：面包屑「客户 › {公司名} › {姓名}」（无公司时「客户 › {姓名}」）+ 48px 头像 + 姓名
 * （行内改）+ 属性行（所属公司 / 职位 / 邮箱 / 电话，空值「—」）+「活动」tab。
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
  const { state, retry, setData } = useContact(contactId);
  const companies = useCompanies("");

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

  if (state.status === "loading") {
    return <RecordHeaderSkeleton parents={[CUSTOMERS_CRUMB]} attributes={4} />;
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
        ]}
      />
      {/* 单个 tab 也保持 tab 语义：后续任务等 tab 挂进来不改入口 */}
      <Tabs defaultValue="activity" className="mt-5 gap-4">
        <TabsList variant="line">
          <TabsTrigger value="activity">活动</TabsTrigger>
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
      </Tabs>
    </section>
  );
}
