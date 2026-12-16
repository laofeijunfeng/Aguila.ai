import { useEffect, useState } from "react";
import { Building2, User, X } from "lucide-react";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { fetchCompanies, fetchContacts } from "@/features/customers/api";
import type { TaskLinkRef, TaskLinkType } from "./schema";

/** 搜索防抖：输入停顿 250ms 再请求。 */
export const LINK_SEARCH_DEBOUNCE_MS = 250;

export interface RecordLinkOption {
  type: TaskLinkType;
  id: string;
  name: string;
}

interface LinkGroup {
  value: string;
  items: RecordLinkOption[];
}

interface LinkSelection {
  link: TaskLinkRef;
  label: string;
}

const GROUP_COMPANY = "公司";
const GROUP_CONTACT = "联系人";

function toValue(links: LinkSelection[]): RecordLinkOption[] {
  return links.map(({ link, label }) => ({ type: link.type, id: link.id, name: label }));
}

function toLinks(values: RecordLinkOption[]): LinkSelection[] {
  return values.map((value) => ({
    link: { type: value.type, id: value.id },
    label: value.name,
  }));
}

interface RecordLinkPickerProps {
  links: LinkSelection[];
  onChange: (next: LinkSelection[]) => void;
  disabled?: boolean;
  id?: string;
  /** 弹层开合上报给外层（新建对话框据此设置 escapeBlocked）。 */
  onOpenChange?: (open: boolean) => void;
}

/**
 * 关联记录多选（AGI-5 final-03）：输入即搜公司 / 联系人（各 250ms 防抖），按「公司」「联系人」分组；
 * 已选显示为 chip（可移除）；没有匹配显示「没有匹配的记录」。
 * 选中后清空输入、保持弹层打开，方便连续添加多条；Esc 收起弹层。
 */
export function RecordLinkPicker({
  links,
  onChange,
  disabled = false,
  id,
  onOpenChange,
}: RecordLinkPickerProps) {
  const [query, setQuery] = useState("");
  const trimmed = query.trim();
  const [results, setResults] = useState<{
    query: string;
    options: RecordLinkOption[];
  }>({ query: "", options: [] });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const run = () => {
      Promise.all([
        fetchCompanies(trimmed, controller.signal),
        fetchContacts({ query: trimmed, companyId: "" }, controller.signal),
      ]).then(
        ([companies, contacts]) => {
          if (cancelled) return;
          const options: RecordLinkOption[] = [
            ...companies.map((company) => ({
              type: "company" as const,
              id: company.id,
              name: company.name,
            })),
            ...contacts.map((contact) => ({
              type: "contact" as const,
              id: contact.id,
              name: contact.name,
            })),
          ];
          setResults({ query: trimmed, options });
        },
        // 搜索失败静默：没有可选项，下一次输入重试
        () => {},
      );
    };
    if (trimmed === "") run();
    const timer = trimmed === "" ? undefined : window.setTimeout(run, LINK_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [trimmed]);

  // 只用与当前输入词一致的结果，旧请求的结果不冒充新结果
  const options = results.query === trimmed ? results.options : [];
  const companyItems = options.filter((option) => option.type === "company");
  const contactItems = options.filter((option) => option.type === "contact");
  const groups: LinkGroup[] = [
    ...(companyItems.length > 0 ? [{ value: GROUP_COMPANY, items: companyItems }] : []),
    ...(contactItems.length > 0 ? [{ value: GROUP_CONTACT, items: contactItems }] : []),
  ];
  const selected = toValue(links);

  return (
    <Combobox<RecordLinkOption, true>
      multiple
      items={groups}
      value={selected}
      inputValue={query}
      filter={null}
      disabled={disabled}
      itemToStringLabel={(option) => option.name}
      isItemEqualToValue={(a, b) => a.type === b.type && a.id === b.id}
      onValueChange={(next) => {
        onChange(toLinks(next));
        setQuery("");
      }}
      onInputValueChange={(next, details) => {
        if (details.reason === "item-press") return;
        setQuery(next);
      }}
      onOpenChange={(open, details) => {
        // 多选：选中一项不收起弹层（输入框在弹层外，Base UI 默认会关）
        if (!open && details.reason === "item-press") details.cancel();
        onOpenChange?.(open);
        if (!open) setQuery("");
      }}
    >
      <ComboboxChips className="min-h-11 py-1.5">
        {links.map(({ link, label }) => (
          <ComboboxChip
            key={`${link.type}:${link.id}`}
            showRemove={false}
            className="h-6 gap-1 text-[13px]"
          >
            {link.type === "company" ? (
              <Building2 className="size-3 text-muted-foreground" aria-hidden="true" />
            ) : (
              <User className="size-3 text-muted-foreground" aria-hidden="true" />
            )}
            {label}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`移除关联：${label}`}
              disabled={disabled}
              className="size-5 text-muted-foreground"
              onClick={() =>
                onChange(
                  links.filter(
                    (entry) => !(entry.link.type === link.type && entry.link.id === link.id),
                  ),
                )
              }
            >
              <X aria-hidden="true" />
            </Button>
          </ComboboxChip>
        ))}
        <ComboboxChipsInput
          id={id}
          placeholder="添加记录"
          aria-label="添加记录"
          autoComplete="off"
          disabled={disabled}
        />
      </ComboboxChips>
      <ComboboxContent className="pointer-events-auto">
        <ComboboxEmpty>没有匹配的记录</ComboboxEmpty>
        <ComboboxList>
          {(group: LinkGroup) => (
            <ComboboxGroup key={group.value} items={group.items}>
              <ComboboxLabel>{group.value}</ComboboxLabel>
              <ComboboxCollection>
                {(option: RecordLinkOption) => (
                  <ComboboxItem key={`${option.type}:${option.id}`} value={option}>
                    {option.type === "company" ? (
                      <Building2 className="size-4 text-muted-foreground" aria-hidden="true" />
                    ) : (
                      <User className="size-4 text-muted-foreground" aria-hidden="true" />
                    )}
                    {option.name}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
