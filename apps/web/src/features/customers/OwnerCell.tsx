import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "cn";
import { initialOf } from "@/lib/initial";
import { Dash } from "./ListPage";
import type { OwnerRef } from "./schema";

/**
 * 负责人格：头像（列表 20px / 记录页 28px）+ 邮箱。
 * 已移出成员 = 虚线头像 +「已移出成员」；负责人为 null（用户已被删）显示「—」。
 */
export function OwnerCell({ owner, size = "sm" }: { owner: OwnerRef | null; size?: "sm" | "lg" }) {
  if (owner === null) return <Dash />;
  return (
    <span className="inline-flex items-center gap-2">
      {/* 已移出：虚线框 + background 底（muted-foreground 不放在 muted 底上） */}
      <Avatar
        className={cn(
          size === "sm" ? "size-5" : "size-7",
          owner.removed && "border border-dashed bg-background",
        )}
      >
        <AvatarFallback
          className={cn(
            "text-xs font-medium",
            owner.removed && "bg-background text-muted-foreground",
          )}
        >
          {initialOf(owner.email)}
        </AvatarFallback>
      </Avatar>
      {owner.removed ? <span className="text-muted-foreground">已移出成员</span> : owner.email}
    </span>
  );
}
