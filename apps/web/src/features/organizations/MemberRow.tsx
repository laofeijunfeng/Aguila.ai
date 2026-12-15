import { useEffect, useRef, useState } from "react";
import { Check, Ellipsis, Shield, Trash2, User } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "cn";
import { initialOf } from "@/lib/initial";
import type { MemberItem, MemberRole } from "./schema";
import { useRefocusAfterEdit } from "./useRefocusAfterEdit";

const ROLE_LABEL = { admin: "组织管理员", member: "成员" } as const;
const FADE_MS = 1000;

/** 加入时间按浏览器本地时区显示为 YYYY-MM-DD（设计稿示例 2026-12-15）。 */
function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

type FlashPhase = "lit" | "fading" | "done";

/**
 * 新行高亮（flashToken 每次高亮都换新值）：先带着 accent 底色画一帧，再在 1 秒内淡出到透明；
 * 结束后不再加任何类，hover 恢复表格默认的过渡。
 * 两层 requestAnimationFrame 是为了保证带底色的那一帧真的被画出来，否则不会有淡出。
 */
function useFlash(token: number): FlashPhase | null {
  const [progress, setProgress] = useState<{
    token: number;
    phase: Exclude<FlashPhase, "lit">;
  } | null>(null);

  useEffect(() => {
    if (token === 0) return;
    const frames: number[] = [];
    let timer: number | undefined;
    frames.push(
      window.requestAnimationFrame(() => {
        frames.push(
          window.requestAnimationFrame(() => {
            setProgress({ token, phase: "fading" });
            timer = window.setTimeout(() => setProgress({ token, phase: "done" }), FADE_MS);
          }),
        );
      }),
    );
    return () => {
      for (const frame of frames) window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [token]);

  if (token === 0) return null;
  return progress?.token === token ? progress.phase : "lit";
}

interface MemberRowProps {
  member: MemberItem;
  /** 自己那行：邮箱后标「（你）」，菜单里没有「移除成员」。 */
  isSelf: boolean;
  /** 能否操作这一行；组织只剩自己一个管理员时自己那行没有任何操作。 */
  canManage: boolean;
  /** 非零表示要高亮，每次高亮换新值。 */
  flashToken: number;
  /** 改角色成功后的短暂「已更新」。 */
  updated: boolean;
  /** 正在改这一行的角色：菜单触发器禁用。 */
  busy: boolean;
  onRoleChange: (member: MemberItem, role: MemberRole) => void;
  onRemove: (member: MemberItem) => void;
}

/**
 * 成员表的一行：头像 + 邮箱（+「（你）」/ Badge「待加入」）/ 角色（+「已更新」）/ 加入时间 /「⋯」菜单。
 * 菜单：设为组织管理员（成员行）或设为成员（管理员行）→ 分隔线 → 移除成员；自己那行不出「移除成员」。
 */
export function MemberRow({
  member,
  isSelf,
  canManage,
  flashToken,
  updated,
  busy,
  onRoleChange,
  onRemove,
}: MemberRowProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const phase = useFlash(flashToken);
  // 改角色进行中触发器是 disabled，结束后把焦点还给它（菜单关闭时焦点本来就在它上面）
  useRefocusAfterEdit(busy, trigger);
  const pending = member.status === "pending";
  const isAdmin = member.role === "admin";

  return (
    <TableRow
      data-testid="member-row"
      data-status={member.status}
      data-email={member.email}
      className={cn(
        phase === "lit" && "bg-accent/55 motion-reduce:bg-transparent",
        phase !== null && "duration-1000",
      )}
    >
      <TableCell>
        <div className="flex items-center gap-2.5">
          {/* 待加入：虚线框 + background 底（muted-foreground 不放在 muted 底上） */}
          <Avatar className={cn("size-7", pending && "border border-dashed bg-background")}>
            <AvatarFallback
              className={cn(
                "text-xs font-medium",
                pending && "bg-background text-muted-foreground",
              )}
            >
              {initialOf(member.email)}
            </AvatarFallback>
          </Avatar>
          <span className="font-medium">{member.email}</span>
          {isSelf && <span className="text-[13px] font-normal text-muted-foreground">（你）</span>}
          {pending && (
            <Badge variant="outline" className="ml-2">
              待加入
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-2">
          {isAdmin ? <Badge variant="secondary">{ROLE_LABEL.admin}</Badge> : ROLE_LABEL.member}
          {/* 容器常驻，变化时读屏播报 */}
          <span aria-live="polite" data-testid="role-updated">
            {updated && (
              <span className="inline-flex items-center gap-1 text-[13px] text-muted-foreground">
                <Check className="size-3.5" aria-hidden="true" />
                已更新
              </span>
            )}
          </span>
        </span>
      </TableCell>
      <TableCell>
        {member.joinedAt === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          formatDate(member.joinedAt)
        )}
      </TableCell>
      <TableCell className="text-right">
        {canManage && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                ref={trigger}
                variant="ghost"
                size="icon"
                className="size-9 text-muted-foreground"
                aria-label={`${member.email} 的更多操作`}
                data-testid="member-menu"
                disabled={busy}
              >
                <Ellipsis aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-42">
              <DropdownMenuItem onSelect={() => onRoleChange(member, isAdmin ? "member" : "admin")}>
                {isAdmin ? <User aria-hidden="true" /> : <Shield aria-hidden="true" />}
                {isAdmin ? "设为成员" : "设为组织管理员"}
              </DropdownMenuItem>
              {!isSelf && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => onRemove(member)}>
                    <Trash2 aria-hidden="true" />
                    移除成员
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </TableCell>
    </TableRow>
  );
}
