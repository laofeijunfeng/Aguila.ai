import { cn } from "cn";

/** 字母 A 占位标志（与设计稿一致；品牌资产「翼形 A」入库后在这里替换）。 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2 text-[15px] font-semibold", className)}>
      <span
        aria-hidden="true"
        className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
      >
        A
      </span>
      Aguila
    </span>
  );
}
