import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import type { ListSort } from "./lib/sort";

interface SortableHeadProps<K extends string> {
  label: string;
  sortKey: K;
  sort: ListSort<K>;
  onSort: (key: K) => void;
}

/**
 * 可排序列头（design-system「对象列表页与记录页通用规则」）：th 上 aria-sort，
 * 内嵌 ghost sm 按钮，文字 + 图标：当前升序 ↑、当前降序 ↓、未排序 ⇅（装饰）。
 * 按钮可访问名「按{列名}排序」；窄屏（<768px）点击目标提升到 44px。
 */
export function SortableHead<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
}: SortableHeadProps<K>) {
  const active = sort.key === sortKey;
  const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`按${label}排序`}
        onClick={() => onSort(sortKey)}
        className="-ml-2.5 text-[13px] text-muted-foreground hover:text-foreground max-md:h-11"
      >
        {label}
        <Icon aria-hidden="true" />
      </Button>
    </TableHead>
  );
}
