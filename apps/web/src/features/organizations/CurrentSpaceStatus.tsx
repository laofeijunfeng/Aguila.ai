import { Check } from "lucide-react";

/** 「当前空间」状态：勾图标 + 文字，不只靠颜色；不是当前空间时给破折号。 */
export function CurrentSpaceStatus({ isCurrent }: { isCurrent: boolean }) {
  if (!isCurrent) {
    return <span className="text-[13px] text-muted-foreground">—</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap text-muted-foreground">
      <Check className="size-3.5" aria-hidden="true" />
      当前空间
    </span>
  );
}
