import type { ReactNode, RefObject } from "react";
import { Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover";

interface RenameTipProps {
  open: boolean;
  /** 任何方式关闭（知道了 / 去修改 / 点外部 / Esc）都等同「知道了」。 */
  onDismiss: () => void;
  onGoToSettings: () => void;
  /** 关闭后焦点回到的元素（切换器触发器）。 */
  returnFocusTo: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * 首次进入的一次性提示（design-system「组织与空间」）：切换器右侧、非模态。
 * 用 PopoverAnchor 而不是 PopoverTrigger：触发器同时是下拉菜单的 Trigger，
 * 两个 Trigger 抢同一个按钮会把 aria-haspopup / aria-expanded 互相覆盖。
 * 打开时焦点落到「去修改」；Esc 关闭后回到切换器。
 */
export function RenameTip({
  open,
  onDismiss,
  onGoToSettings,
  returnFocusTo,
  children,
}: RenameTipProps) {
  return (
    <Popover open={open} onOpenChange={(next) => !next && onDismiss()}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        aria-label="提示"
        data-testid="rename-tip"
        className="w-70 px-4 py-3.5"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
      >
        <PopoverHeader className="gap-1">
          <PopoverTitle className="flex items-center gap-2 font-medium">
            <Lightbulb className="size-4 shrink-0" aria-hidden="true" />
            组织名和空间名都可以修改
          </PopoverTitle>
          <PopoverDescription className="text-[13px]">
            点这里查看空间列表，或打开组织设置改名。
          </PopoverDescription>
        </PopoverHeader>
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={onGoToSettings}>
            去修改
          </Button>
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            知道了
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
