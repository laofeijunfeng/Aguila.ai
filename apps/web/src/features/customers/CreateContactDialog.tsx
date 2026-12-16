import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { CircleAlert } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { EMAIL_PATTERN } from "@/lib/email";
import { toastError } from "@/lib/toast";
import { createContact } from "./api";
import { CompanyCombobox } from "./CompanyCombobox";
import { FormDialog } from "./FormDialog";
import { NameAvatar } from "./NameAvatar";
import {
  type Company,
  type CompanyRef,
  type Contact,
  type CreateContactInput,
  JOB_TITLE_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PHONE_MAX_LENGTH,
} from "./schema";

const NAME_REQUIRED = "姓名不能为空";
const EMAIL_INVALID = "邮箱格式不正确";

type ContactField = "name" | "email" | "phone" | "jobTitle";

/** 400 的文案 → 就近显示在哪个字段下（文案与服务端一致，details 为 null，只能按原话对）。 */
const FIELD_BY_MESSAGE: Record<string, ContactField> = {
  联系人姓名不能为空: "name",
  "联系人姓名最多 64 个字符": "name",
  [EMAIL_INVALID]: "email",
  "电话最多 32 个字符": "phone",
  "职位最多 64 个字符": "jobTitle",
};

interface CreateContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 新建成功：把接口返回的联系人交给调用方插入。 */
  onCreated: (contact: Contact) => void;
  /**
   * 公司页入口：传当前公司，所属公司只读并标「当前公司」。
   * 列表入口：不传，所属公司是可搜下拉，选项来自 companies；null = 公司还在加载。
   * 公司列表加载失败时传 companiesError：下拉禁用，字段下说明原因并给「重试」。
   */
  company?: CompanyRef;
  companies?: Company[] | null;
  companiesError?: { message: string; onRetry: () => void } | null;
  /** 打开对话框的按钮：关闭后焦点回到这里。 */
  opener: RefObject<HTMLElement | null>;
  /** 打开它的按钮已不在（空态按钮随列表变化卸载）时，焦点回到这里。 */
  fallbackFocus: RefObject<HTMLElement | null>;
}

/**
 * 新建联系人（plan B7）：只需填姓名；邮箱 / 电话 / 职位 / 所属公司选填。
 * 校验、提交中、成功、失败、键盘同新建公司：姓名 trim 为空时主按钮禁用，输入过再清空才提示；
 * 邮箱非空且格式不对提示「邮箱格式不正确」；失败保留输入，400 的字段文案就近显示，其余 Toast。
 * 调用方在打开时换 key，所以每次打开都是空表单。
 */
export function CreateContactDialog({
  open,
  onOpenChange,
  onCreated,
  company,
  companies = null,
  companiesError = null,
  opener,
  fallbackFocus,
}: CreateContactDialogProps) {
  const formId = useId();
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<ContactField, string>>>({});
  const nameInput = useRef<HTMLInputElement>(null);
  // 所属公司下拉展开时，Esc 只收起下拉、不关对话框（FormDialog 的 escapeBlocked）
  const [companyOpen, setCompanyOpen] = useState(false);

  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  const nameError = serverErrors.name ?? (nameTouched && trimmedName === "" ? NAME_REQUIRED : null);
  const emailError =
    serverErrors.email ??
    (trimmedEmail !== "" && !EMAIL_PATTERN.test(trimmedEmail) ? EMAIL_INVALID : null);
  const phoneError = serverErrors.phone ?? null;
  const jobTitleError = serverErrors.jobTitle ?? null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trimmedName === "" || emailError !== null || submitting) return;
    setSubmitting(true);
    setServerErrors({});
    const input: CreateContactInput = {
      name: trimmedName,
      email: trimmedEmail === "" ? undefined : trimmedEmail.toLowerCase(),
      phone: phone.trim() === "" ? undefined : phone.trim(),
      jobTitle: jobTitle.trim() === "" ? undefined : jobTitle.trim(),
      companyId: company ? company.id : (companyId ?? undefined),
    };
    try {
      const contact = await createContact(input);
      onCreated(contact);
      onOpenChange(false);
    } catch (cause) {
      const message = cause instanceof ApiError && cause.status === 400 ? cause.message : undefined;
      const field = message === undefined ? undefined : FIELD_BY_MESSAGE[message];
      if (field !== undefined && message !== undefined) {
        setServerErrors({ [field]: message });
      } else {
        toastError("无法新建联系人", "请稍后重试。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const ids = {
    name: `${formId}-name`,
    email: `${formId}-email`,
    phone: `${formId}-phone`,
    jobTitle: `${formId}-job-title`,
    company: `${formId}-company`,
    companyLabel: `${formId}-company-label`,
    companyHint: `${formId}-company-hint`,
  };
  const hint = "text-xs font-normal text-muted-foreground";
  const errorClass = "flex items-center gap-1.5 text-[13px]";
  const canSubmit = trimmedName !== "" && emailError === null && !submitting;
  // 列表入口：公司为零时下拉禁用并说明；还在加载时先禁用
  const noCompanies = companies !== null && companies.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <FormDialog
        title="新建联系人"
        description="只需填姓名，其余可以以后再补。"
        submitting={submitting}
        submitDisabled={!canSubmit}
        submitLabel="新建联系人"
        busyLabel="新建中…"
        onSubmit={(event) => void onSubmit(event)}
        initialFocus={nameInput}
        opener={opener}
        fallbackFocus={fallbackFocus}
        escapeBlocked={companyOpen}
      >
        <FieldGroup className="gap-4">
          <Field data-invalid={nameError ? true : undefined}>
            <FieldLabel htmlFor={ids.name}>姓名</FieldLabel>
            <Input
              ref={nameInput}
              id={ids.name}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameTouched(true);
              }}
              placeholder="姓名"
              autoComplete="off"
              maxLength={NAME_MAX_LENGTH}
              disabled={submitting}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${ids.name}-error` : undefined}
            />
            {nameError && (
              <FieldError id={`${ids.name}-error`} className={errorClass}>
                <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {nameError}
              </FieldError>
            )}
          </Field>

          <Field data-invalid={emailError ? true : undefined}>
            <FieldLabel htmlFor={ids.email}>
              邮箱<span className={hint}>选填</span>
            </FieldLabel>
            <Input
              id={ids.email}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              autoComplete="off"
              disabled={submitting}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? `${ids.email}-error` : undefined}
            />
            {emailError && (
              <FieldError id={`${ids.email}-error`} className={errorClass}>
                <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {emailError}
              </FieldError>
            )}
          </Field>

          <Field data-invalid={phoneError ? true : undefined}>
            <FieldLabel htmlFor={ids.phone}>
              电话<span className={hint}>选填</span>
            </FieldLabel>
            <Input
              id={ids.phone}
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="手机或座机"
              autoComplete="off"
              maxLength={PHONE_MAX_LENGTH}
              disabled={submitting}
              aria-invalid={phoneError ? true : undefined}
              aria-describedby={phoneError ? `${ids.phone}-error` : undefined}
            />
            {phoneError && (
              <FieldError id={`${ids.phone}-error`} className={errorClass}>
                <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {phoneError}
              </FieldError>
            )}
          </Field>

          <Field data-invalid={jobTitleError ? true : undefined}>
            <FieldLabel htmlFor={ids.jobTitle}>
              职位<span className={hint}>选填</span>
            </FieldLabel>
            <Input
              id={ids.jobTitle}
              value={jobTitle}
              onChange={(event) => setJobTitle(event.target.value)}
              placeholder="例如：采购总监"
              autoComplete="off"
              maxLength={JOB_TITLE_MAX_LENGTH}
              disabled={submitting}
              aria-invalid={jobTitleError ? true : undefined}
              aria-describedby={jobTitleError ? `${ids.jobTitle}-error` : undefined}
            />
            {jobTitleError && (
              <FieldError id={`${ids.jobTitle}-error`} className={errorClass}>
                <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {jobTitleError}
              </FieldError>
            )}
          </Field>

          {/* 公司页入口的所属公司是只读文本：没有控件可关联，用 aria-labelledby 把字段组指向标签 */}
          <Field aria-labelledby={company ? ids.companyLabel : undefined}>
            <FieldLabel id={ids.companyLabel} htmlFor={company ? undefined : ids.company}>
              所属公司<span className={hint}>{company ? "当前公司" : "选填"}</span>
            </FieldLabel>
            {company ? (
              <p className="flex min-h-11 items-center gap-2">
                <NameAvatar name={company.name} />
                {company.name}
              </p>
            ) : (
              <>
                <CompanyCombobox
                  id={ids.company}
                  companies={companies ?? []}
                  value={companyId}
                  onValueChange={setCompanyId}
                  onOpenChange={setCompanyOpen}
                  disabled={
                    submitting || companies === null || noCompanies || companiesError !== null
                  }
                  aria-describedby={noCompanies || companiesError ? ids.companyHint : undefined}
                />
                {noCompanies && (
                  <FieldDescription id={ids.companyHint} className="text-[13px]">
                    还没有公司
                  </FieldDescription>
                )}
                {companiesError && (
                  <div className="flex flex-wrap items-center gap-2">
                    <FieldDescription id={ids.companyHint} className="text-[13px]">
                      {companiesError.message}
                    </FieldDescription>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={companiesError.onRetry}
                      className="max-md:h-11"
                    >
                      重试
                    </Button>
                  </div>
                )}
              </>
            )}
          </Field>
        </FieldGroup>
      </FormDialog>
    </Dialog>
  );
}
