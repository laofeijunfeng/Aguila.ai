import { Button } from "@/components/ui/button";
import type { NextDueItem } from "./schema";
import { DueCell } from "./TaskCells";

interface NextDueCellProps {
  item: NextDueItem | null;
  /** next-due 还没回来：先留空，不闪「—」。 */
  ready?: boolean;
  onLocate: () => void;
}

/**
 * 公司列表的「下一个到期任务」列：标题链接按钮 + 到期（不含指派人）；
 * 没有 → 「—」。
 */
export function NextDueCell({ item, ready = true, onLocate }: NextDueCellProps) {
  if (!ready) return <span aria-hidden="true" />;
  if (!item) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <Button
        variant="link"
        className="h-auto max-w-[180px] justify-start truncate p-0 text-left font-normal"
        onClick={(event) => {
          // 公司列表整行可点（打开记录页）：点这一格只定位任务，不让行点击把它盖掉
          event.stopPropagation();
          onLocate();
        }}
      >
        {item.title}
      </Button>
      <DueCell due={item.due} status="not_started" className="shrink-0" />
    </span>
  );
}
