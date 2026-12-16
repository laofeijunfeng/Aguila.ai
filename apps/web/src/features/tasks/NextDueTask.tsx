import { Button } from "@/components/ui/button";
import type { NextDueItem } from "./schema";
import { AssigneeCell, DueCell } from "./TaskCells";

interface NextDueTaskProps {
  /** 页面层用 useNextDue 批量查到的这一条；null = 无待办。 */
  item: NextDueItem | null;
  /** next-due 还没回来：先渲染空占位，不闪「无待办」。 */
  ready: boolean;
  onLocate: (taskId: string) => void;
}

/**
 * 记录页头部「下一个到期任务」（AGI-5 final-07 ③）：无 → 「无待办」；
 * 有 → 标题链接按钮 + 到期 + 指派人（小号），点击 onLocate(task.id)。
 */
export function NextDueTask({ item, ready, onLocate }: NextDueTaskProps) {
  if (!ready) return <span className="text-muted-foreground" aria-hidden="true" />;
  if (!item) return <span className="text-muted-foreground">无待办</span>;
  return (
    <Button
      variant="link"
      className="h-auto justify-start gap-2 p-0 text-left font-normal whitespace-normal"
      onClick={() => onLocate(item.id)}
    >
      <span className="font-medium text-foreground underline-offset-4 hover:underline">
        {item.title}
      </span>
      <DueCell due={item.due} status="not_started" />
      <AssigneeCell assignee={item.assignee} className="text-[13px]" />
    </Button>
  );
}
