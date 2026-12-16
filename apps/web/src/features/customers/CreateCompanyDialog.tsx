import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { CircleAlert, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSpaceSession } from "@/features/auth/useSession";
import { ApiError } from "@/lib/api";
import { toastError } from "@/lib/toast";
import { createCompany, findCompanyDuplicates } from "./api";
import { FormDialog } from "./FormDialog";
import { normalizeDomain } from "./lib/domain";
import { OwnerCell } from "./OwnerCell";
import {
  type Company,
  type CompanyDuplicates,
  type CompanyRef,
  type CreateCompanyInput,
  NAME_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  type Person,
} from "./schema";

/** 同名提示防抖（plan B5：300ms）。 */
const DUPLICATE_DEBOUNCE_MS = 300;

const NAME_REQUIRED = "公司名称不能为空";
const DOMAIN_INVALID = "域名格式不正确，例如 example.com";
const NOTES_TOO_LONG = "备注最多 2000 个字符";

type CompanyField = "name" | "domain" | "owner" | "notes";

/** 400 的文案 → 就近显示在哪个字段下（文案与服务端一致，details 为 null，只能按原话对）。 */
const FIELD_BY_MESSAGE: Record<string, CompanyField> = {
  [NAME_REQUIRED]: "name",
  "公司名称最多 64 个字符": "name",
  [DOMAIN_INVALID]: "domain",
  负责人必须是当前空间的成员: "owner",
  [NOTES_TOO_LONG]: "notes",
};

/** 「{名}（{域名}）、{名}。仍然可以保存，两家都会显示。」；没有域名的公司只写名字。 */
function describeDuplicates(companies: CompanyRef[]): string {
  const names = companies.map((company) =>
    company.domain === "" ? company.name : `${company.name}（${company.domain}）`,
  );
  return `${names.join("、")}。仍然可以保存，两家都会显示。`;
}

interface CreateCompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 新建成功：把接口返回的公司交给列表插入。 */
  onCreated: (company: Company) => void;
  /** 成员目录（负责人选项）；null = 还在加载或加载失败，此时下拉禁用并保留预填值。 */
  people: Person[] | null;
  /** 打开对话框的按钮：关闭后焦点回到这里。 */
  opener: RefObject<HTMLElement | null>;
  /** 打开它的按钮已不在（空态按钮随列表变化卸载）时，焦点回到这里。 */
  fallbackFocus: RefObject<HTMLElement | null>;
}

/**
 * 新建公司（plan B5）：只需填名称；域名 / 负责人（预填当前用户）/ 备注选填。
 * 名称 trim 为空时主按钮禁用，输入过再清空才提示「公司名称不能为空」；
 * 名称或域名与已有公司完全相同时字段下方 Alert 提示但不拦；提交中全部禁用；
 * 成功关闭并交给列表插入；失败保留输入，400 的字段文案就近显示，其余 Toast。
 * 调用方在打开时换 key，所以每次打开都是空表单。
 */
export function CreateCompanyDialog({
  open,
  onOpenChange,
  onCreated,
  people,
  opener,
  fallbackFocus,
}: CreateCompanyDialogProps) {
  const me = useSpaceSession();
  const formId = useId();
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [domain, setDomain] = useState("");
  const [ownerUserId, setOwnerUserId] = useState(me?.user.id ?? "");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<CompanyField, string>>>({});
  const [duplicates, setDuplicates] = useState<{
    name: string;
    domain: string;
    value: CompanyDuplicates;
  } | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  const trimmedName = name.trim();
  const normalizedDomain = domain.trim() === "" ? "" : normalizeDomain(domain);
  const nameError = serverErrors.name ?? (nameTouched && trimmedName === "" ? NAME_REQUIRED : null);
  const domainError = serverErrors.domain ?? (normalizedDomain === null ? DOMAIN_INVALID : null);
  const notesError =
    serverErrors.notes ?? (notes.length > NOTES_MAX_LENGTH ? NOTES_TOO_LONG : null);
  const ownerError = serverErrors.owner ?? null;

  // 同名提示：名称或域名变化后 300ms 再查；两者都为空不查。结果带着当时的查询词，旧的提示不冒充新的
  const dupDomain = normalizedDomain ?? "";
  useEffect(() => {
    if (trimmedName === "" && dupDomain === "") return;
    const controller = new AbortController();
    let cancelled = false;
    const timer = window.setTimeout(() => {
      findCompanyDuplicates(trimmedName, dupDomain, controller.signal).then(
        (value) => {
          if (!cancelled) setDuplicates({ name: trimmedName, domain: dupDomain, value });
        },
        // 提示拿不到不影响新建：静默
        () => {},
      );
    }, DUPLICATE_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [trimmedName, dupDomain]);
  const currentDuplicates =
    duplicates?.name === trimmedName && duplicates.domain === dupDomain ? duplicates.value : null;
  const byName = currentDuplicates?.byName ?? [];
  const byDomain = currentDuplicates?.byDomain ?? [];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trimmedName === "" || normalizedDomain === null || notesError !== null || submitting)
      return;
    setSubmitting(true);
    setServerErrors({});
    const input: CreateCompanyInput = {
      name: trimmedName,
      domain: normalizedDomain === "" ? undefined : normalizedDomain,
      ownerUserId,
      notes: notes === "" ? undefined : notes,
    };
    try {
      const company = await createCompany(input);
      onCreated(company);
      onOpenChange(false);
    } catch (cause) {
      const message = cause instanceof ApiError && cause.status === 400 ? cause.message : undefined;
      const field = message === undefined ? undefined : FIELD_BY_MESSAGE[message];
      if (field !== undefined && message !== undefined) {
        setServerErrors({ [field]: message });
      } else {
        toastError("无法新建公司", "请稍后重试。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const ids = {
    name: `${formId}-name`,
    domain: `${formId}-domain`,
    domainHint: `${formId}-domain-hint`,
    owner: `${formId}-owner`,
    notes: `${formId}-notes`,
  };
  // 目录没就绪时只列当前用户：下拉禁用，触发器仍显示预填的负责人
  const options = people ?? (me ? [me.user] : []);
  const hint = "text-xs font-normal text-muted-foreground";
  const errorClass = "flex items-center gap-1.5 text-[13px]";
  const canSubmit =
    trimmedName !== "" && normalizedDomain !== null && notesError === null && !submitting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <FormDialog
        title="新建公司"
        description="只需填名称，其余可以以后再补。"
        submitting={submitting}
        submitDisabled={!canSubmit}
        submitLabel="新建公司"
        busyLabel="新建中…"
        onSubmit={(event) => void onSubmit(event)}
        initialFocus={nameInput}
        opener={opener}
        fallbackFocus={fallbackFocus}
      >
        <FieldGroup className="gap-4">
          <Field data-invalid={nameError ? true : undefined}>
            <FieldLabel htmlFor={ids.name}>名称</FieldLabel>
            <Input
              ref={nameInput}
              id={ids.name}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameTouched(true);
              }}
              placeholder="公司名称"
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
            {byName.length > 0 && (
              <Alert role="status">
                <Info aria-hidden="true" />
                <AlertTitle>已有同名公司</AlertTitle>
                <AlertDescription className="text-[13px]">
                  {describeDuplicates(byName)}
                </AlertDescription>
              </Alert>
            )}
          </Field>

          <Field data-invalid={domainError ? true : undefined}>
            <FieldLabel htmlFor={ids.domain}>
              域名<span className={hint}>选填</span>
            </FieldLabel>
            <Input
              id={ids.domain}
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              placeholder="example.com"
              autoComplete="off"
              maxLength={253}
              disabled={submitting}
              aria-invalid={domainError ? true : undefined}
              aria-describedby={domainError ? `${ids.domain}-error` : ids.domainHint}
            />
            {domainError ? (
              <FieldError id={`${ids.domain}-error`} className={errorClass}>
                <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {domainError}
              </FieldError>
            ) : (
              <FieldDescription id={ids.domainHint} className="text-[13px]">
                显示在列表里，用来区分同名公司。
              </FieldDescription>
            )}
            {byDomain.length > 0 && (
              <Alert role="status">
                <Info aria-hidden="true" />
                <AlertTitle>已有公司使用这个域名</AlertTitle>
                <AlertDescription className="text-[13px]">
                  {describeDuplicates(byDomain)}
                </AlertDescription>
              </Alert>
            )}
          </Field>

          <Field data-invalid={ownerError ? true : undefined}>
            <FieldLabel htmlFor={ids.owner}>
              负责人<span className={hint}>默认是你，可改</span>
            </FieldLabel>
            <Select
              value={ownerUserId}
              onValueChange={setOwnerUserId}
              disabled={submitting || people === null}
            >
              <SelectTrigger
                id={ids.owner}
                className="w-full data-[size=default]:h-11"
                aria-invalid={ownerError ? true : undefined}
                aria-describedby={ownerError ? `${ids.owner}-error` : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    <OwnerCell owner={{ id: person.id, email: person.email, removed: false }} />
                    {person.id === me?.user.id && (
                      <span className="text-muted-foreground">（你）</span>
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {ownerError && (
              <FieldError id={`${ids.owner}-error`} className={errorClass}>
                <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {ownerError}
              </FieldError>
            )}
          </Field>

          <Field data-invalid={notesError ? true : undefined}>
            <FieldLabel htmlFor={ids.notes}>
              备注<span className={hint}>选填</span>
            </FieldLabel>
            <Textarea
              id={ids.notes}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="补充说明"
              rows={3}
              disabled={submitting}
              aria-invalid={notesError ? true : undefined}
              aria-describedby={notesError ? `${ids.notes}-error` : undefined}
            />
            {notesError && (
              <FieldError id={`${ids.notes}-error`} className={errorClass}>
                <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {notesError}
              </FieldError>
            )}
          </Field>
        </FieldGroup>
      </FormDialog>
    </Dialog>
  );
}
