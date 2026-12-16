import { cn } from "cn";
import { initialOf } from "@/lib/initial";

/** 公司的首字方块（24px、描边、首字）：与联系人 / 负责人的圆形头像区分开；纯装饰，读屏跳过。 */
export function NameAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-sm border text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      {initialOf(name)}
    </span>
  );
}
