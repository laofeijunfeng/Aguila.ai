import {
  Combobox,
  ComboboxClear,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { NameAvatar } from "./NameAvatar";
import type { Company } from "./schema";

interface CompanyComboboxProps {
  id: string;
  /** 可选的全部公司（本空间，不带搜索词）。 */
  companies: Company[];
  /** 选中的公司 id；null = 未选。 */
  value: string | null;
  onValueChange: (companyId: string | null) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  /** 原位修改时一挂载就展开（铅笔点开）；关闭由 onOpenChange 告诉调用方。 */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 没有 <label> 关联时（原位修改）用它给输入框可访问名。 */
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/** 输入即按公司名或域名过滤（不分大小写子串）；空查询显示全部。 */
function matches(company: Company, query: string): boolean {
  const q = query.trim().toLowerCase();
  return (
    q === "" || company.name.toLowerCase().includes(q) || company.domain.toLowerCase().includes(q)
  );
}

/**
 * 「所属公司」可搜下拉（shadcn Combobox / Base UI，plan B7）：items = 全部公司，输入框显示公司名，
 * 选中值是公司 id；选项 = 首字方块 + 公司名 + 域名副文本；没有匹配显示「没有匹配的公司」；可清空。
 * 新建联系人对话框（列表入口）与联系人记录页的原位修改共用。
 */
export function CompanyCombobox({
  id,
  companies,
  value,
  onValueChange,
  disabled,
  autoFocus,
  defaultOpen,
  onOpenChange,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedby,
}: CompanyComboboxProps) {
  const selected = companies.find((company) => company.id === value) ?? null;
  return (
    <Combobox
      items={companies}
      value={selected}
      onValueChange={(company) => onValueChange(company?.id ?? null)}
      itemToStringLabel={(company) => company.name}
      isItemEqualToValue={(a, b) => a.id === b.id}
      filter={matches}
      // 输入后自动高亮第一项：Enter 直接选中，而不是提交表单
      autoHighlight
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        placeholder="选择公司"
        showClear={false}
        triggerLabel="打开公司列表"
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedby}
        className="h-11"
      >
        {/* 自己放清除钮：组件内置的那个没有可访问名 */}
        <ComboboxClear
          aria-label="清除所属公司"
          className="pointer-coarse:size-11 max-md:size-11"
        />
      </ComboboxInput>
      {/* 模态对话框打开时会给 body 加 pointer-events: none，弹层渲染在 body 级的 portal 里会跟着失效；
          这里显式恢复可点。关闭态 Base UI 用内联样式置回 none，优先级更高，不受影响。 */}
      <ComboboxContent className="pointer-events-auto">
        <ComboboxEmpty>没有匹配的公司</ComboboxEmpty>
        <ComboboxList>
          {(company: Company) => (
            <ComboboxItem key={company.id} value={company}>
              <NameAvatar name={company.name} />
              <span className="grid leading-tight">
                <span>{company.name}</span>
                {company.domain !== "" && (
                  <span className="text-xs text-muted-foreground">{company.domain}</span>
                )}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
