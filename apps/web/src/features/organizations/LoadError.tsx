import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** 列表加载失败：说明原因并给「重试」；role="alert" 让读屏立刻播报。 */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>无法加载</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-2">
        <span>{message}</span>
        <Button size="sm" variant="outline" onClick={onRetry}>
          重试
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** 表格加载中的一行占位：头像块 + 文字条，数量按列数给。 */
export function SkeletonRow({ cells, avatar = false }: { cells: number; avatar?: boolean }) {
  return (
    <>
      {Array.from({ length: cells }, (_, index): ReactNode => (
        <td key={index} className="px-4 py-3">
          <div className="flex items-center gap-2.5">
            {index === 0 && avatar && (
              <div className="size-7 animate-pulse rounded-full bg-muted" />
            )}
            <div className="h-3.5 w-24 animate-pulse rounded-md bg-muted" />
          </div>
        </td>
      ))}
    </>
  );
}
