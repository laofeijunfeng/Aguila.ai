import { useCallback, useState } from "react";
import type { Company, Contact } from "../schema";

export type SortDir = "asc" | "desc";

/** 列表当前的排序：只在内存里，刷新回默认。 */
export interface ListSort<K extends string> {
  key: K;
  dir: SortDir;
}

/** 中文按拼音、数字按数值（「公司 2」排在「公司 10」前），不区分大小写。 */
const collator = new Intl.Collator("zh", { sensitivity: "base", numeric: true });

export function compareName(a: string, b: string): number {
  return collator.compare(a, b);
}

/** 主键比较 → 名称 → id 升序兜底，保证同样数据每次排出来一样。 */
function orderRows<T extends { id: string; name: string }>(
  rows: readonly T[],
  comparePrimary: (a: T, b: T) => number,
): T[] {
  return [...rows].sort(
    (a, b) =>
      comparePrimary(a, b) ||
      compareName(a.name, b.name) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** 「没有值」的行永远排最后，不受排序方向影响；两边都有值才比大小。 */
function nullsLast<T>(a: T | null, b: T | null, compare: (a: T, b: T) => number): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return compare(a, b);
}

export type CompanySortKey = "name" | "owner" | "lastActivityAt";

/** 客户列表：名称拼音；负责人按邮箱；最近活动时间按时间数值。desc 只反转主键比较。 */
export function sortCompanies(rows: readonly Company[], sort: ListSort<CompanySortKey>): Company[] {
  const sign = sort.dir === "desc" ? -1 : 1;
  return orderRows(rows, (a, b) => {
    switch (sort.key) {
      case "name":
        return sign * compareName(a.name, b.name);
      case "owner":
        return nullsLast(a.owner, b.owner, (x, y) => sign * compareName(x.email, y.email));
      case "lastActivityAt":
        return sign * ((Date.parse(a.lastActivityAt) || 0) - (Date.parse(b.lastActivityAt) || 0));
    }
  });
}

export type ContactSortKey = "name" | "company";

/** 联系人列表：姓名拼音；所属公司按公司名，无公司排最后。 */
export function sortContacts(rows: readonly Contact[], sort: ListSort<ContactSortKey>): Contact[] {
  const sign = sort.dir === "desc" ? -1 : 1;
  return orderRows(rows, (a, b) => {
    switch (sort.key) {
      case "name":
        return sign * compareName(a.name, b.name);
      case "company":
        return nullsLast(a.company, b.company, (x, y) => sign * compareName(x.name, y.name));
    }
  });
}

/**
 * 列表排序状态：点未排序列 → 该列升序；点当前列 → 升降互换。
 * 永远只按一列排，平局由 sortCompanies / sortContacts 兜底。
 */
export function useListSort<K extends string>(
  defaultKey: K,
): {
  sort: ListSort<K>;
  toggle: (key: K) => void;
} {
  const [sort, setSort] = useState<ListSort<K>>({ key: defaultKey, dir: "asc" });
  const toggle = useCallback((key: K) => {
    setSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" },
    );
  }, []);
  return { sort, toggle };
}
