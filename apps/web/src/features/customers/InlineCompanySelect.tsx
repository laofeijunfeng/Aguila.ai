import { useRef, useState } from "react";
import { Link } from "react-router";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SavedIndicator } from "@/features/organizations/InlineNameField";
import { useRefocusAfterEdit } from "@/features/organizations/useRefocusAfterEdit";
import { toastError } from "@/lib/toast";
import { CompanyCombobox } from "./CompanyCombobox";
import { Dash } from "./ListPage";
import { NameAvatar } from "./NameAvatar";
import type { Company, CompanyRef } from "./schema";

interface InlineCompanySelectProps {
  /** 联系人当前所属公司；null = 无公司。 */
  company: CompanyRef | null;
  /** 可选的全部公司。 */
  companies: Company[];
  /** 公司列表还在加载：铅笔先禁用（下拉里一个选项都没有时不打开）。 */
  companiesLoading?: boolean;
  /** 公司列表加载失败：点铅笔只提示这一句，不打开空下拉。 */
  companiesError?: string | null;
  /** 改所属公司：companyId 为 null 表示改成无公司；PATCH 由调用方发并就地更新。 */
  onSave: (companyId: string | null) => Promise<void>;
}

/**
 * 联系人记录页「所属公司」的原位修改：显示态 = 首字方块 + 公司链接 + 铅笔「修改所属公司」；
 * 点铅笔原位换成可搜下拉（打开、可清空）。选中后立刻保存，保存中下拉禁用；
 * 成功回显示态 +「已保存」，失败 Toast「无法修改所属公司」并回到显示态。
 */
export function InlineCompanySelect({
  company,
  companies,
  companiesLoading = false,
  companiesError = null,
  onSave,
}: InlineCompanySelectProps) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [saved, setSaved] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  useRefocusAfterEdit(editing, editButton);

  async function choose(companyId: string | null) {
    if (companyId === (company?.id ?? null)) return;
    inFlight.current = true;
    setSaving(true);
    try {
      await onSave(companyId);
      setSaved(true);
    } catch {
      toastError("无法修改所属公司", "请稍后重试。");
    } finally {
      inFlight.current = false;
      setSaving(false);
      setEditing(false);
    }
  }

  if (!editing) {
    return (
      <>
        {company === null ? (
          <Dash />
        ) : (
          <span className="flex items-center gap-2">
            <NameAvatar name={company.name} />
            <Link to={`/customers/${company.id}`}>{company.name}</Link>
          </span>
        )}
        <Button
          ref={editButton}
          variant="ghost"
          size="icon-sm"
          aria-label="修改所属公司"
          disabled={companiesLoading}
          className="max-md:size-11"
          onClick={() => {
            if (companiesError !== null) {
              toastError(companiesError);
              return;
            }
            setSaved(false);
            setEditing(true);
          }}
        >
          <Pencil aria-hidden="true" />
        </Button>
        <SavedIndicator visible={saved} />
      </>
    );
  }

  return (
    <CompanyCombobox
      id="contact-company"
      aria-label="所属公司"
      companies={companies}
      value={company?.id ?? null}
      onValueChange={(companyId) => void choose(companyId)}
      defaultOpen
      // Esc / 点外面关掉下拉就回到显示态；刚选了人正在保存时等保存结束
      onOpenChange={(next) => {
        if (!next && !inFlight.current) setEditing(false);
      }}
      disabled={saving}
      autoFocus
    />
  );
}
