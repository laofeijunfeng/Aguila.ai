import {
  ArrowDown,
  ArrowUp,
  Building2,
  CalendarDays,
  CircleCheck,
  Sparkles,
  TriangleAlert,
  User,
  Workflow,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "cn";
import { initialOf } from "@/lib/initial";
import { formatDueCell, isOverdue } from "./lib/due";
import {
  PRIORITY_LABELS,
  SOURCE_LABELS,
  type TaskAssignee,
  type TaskDue,
  type TaskLink,
  type TaskPriority,
  type TaskSource,
  type TaskStatus,
} from "./schema";

/**
 * 指派人：成员 = 20px 圆形头像 + 邮箱；助理 = secondary 徽章；未指派 = 弱化文字；
 * 已移出成员 = 虚线头像 + 「已移出成员」（不只靠颜色区分）。
 */
export function AssigneeCell({
  assignee,
  className,
}: {
  assignee: TaskAssignee | null;
  className?: string;
}) {
  if (assignee === null) {
    return <span className={cn("text-muted-foreground", className)}>未指派</span>;
  }
  if (assignee.kind === "assistant") {
    return (
      <Badge variant="secondary" className={className}>
        <Sparkles aria-hidden="true" />
        助理
      </Badge>
    );
  }
  const { user } = assignee;
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Avatar className={cn("size-5", user.removed && "border border-dashed bg-background")}>
        <AvatarFallback
          className={cn(
            "text-xs font-medium",
            user.removed && "bg-background text-muted-foreground",
          )}
        >
          {initialOf(user.email)}
        </AvatarFallback>
      </Avatar>
      {user.removed ? (
        <span className="text-muted-foreground">已移出成员</span>
      ) : (
        <span className="truncate">{user.email}</span>
      )}
    </span>
  );
}

/** 到期日：逾期 = destructive + 三角图标；今天加粗；未设 = 弱化「未设」。 */
export function DueCell({
  due,
  status,
  className,
}: {
  due: TaskDue | null;
  status: TaskStatus;
  className?: string;
}) {
  if (due === null) {
    return <span className={cn("text-muted-foreground", className)}>未设</span>;
  }
  if (isOverdue(due, status)) {
    return (
      <span
        className={cn("inline-flex items-center gap-1 font-medium text-destructive", className)}
      >
        <TriangleAlert className="size-3.5" aria-hidden="true" />
        {formatDueCell(due, status)}
      </span>
    );
  }
  const today = formatDueCell(due, status).startsWith("今天");
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-[13px] text-muted-foreground", className)}
    >
      <CalendarDays className="size-3.5" aria-hidden="true" />
      <span className={today ? "font-medium text-foreground" : undefined}>
        {formatDueCell(due, status)}
      </span>
    </span>
  );
}

/** 优先级：高带上箭头并加粗，低带下箭头并弱化，普通只写文字。 */
export function PriorityCell({ priority }: { priority: TaskPriority }) {
  if (priority === "high") {
    return (
      <span className="inline-flex items-center gap-0.5 font-medium">
        <ArrowUp className="size-3.5" aria-hidden="true" />
        {PRIORITY_LABELS.high}
      </span>
    );
  }
  if (priority === "low") {
    return (
      <span className="inline-flex items-center gap-0.5 text-muted-foreground">
        <ArrowDown className="size-3.5" aria-hidden="true" />
        {PRIORITY_LABELS.low}
      </span>
    );
  }
  return <span>{PRIORITY_LABELS.normal}</span>;
}

/** 状态：未开始弱化、进行中描边徽章、已完成勾图标 + 文字。 */
export function StatusBadge({ status }: { status: TaskStatus }) {
  if (status === "done") {
    return (
      <span className="inline-flex items-center gap-1">
        <CircleCheck className="size-3.5" aria-hidden="true" />
        已完成
      </span>
    );
  }
  if (status === "in_progress") {
    return <Badge variant="outline">进行中</Badge>;
  }
  return <span className="text-muted-foreground">未开始</span>;
}

/** 来源：创建后不变；向导（user）弱化为「手工」，其余带图标。 */
export function SourceCell({ source }: { source: TaskSource }) {
  if (source === "user") {
    return <span className="text-muted-foreground">{SOURCE_LABELS.user}</span>;
  }
  const Icon = source === "workflow" ? Workflow : source === "assistant" ? Sparkles : CalendarDays;
  return (
    <span className="inline-flex items-center gap-1 text-[13px]">
      <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
      {SOURCE_LABELS[source]}
    </span>
  );
}

/** 关联记录的 chip：公司带方块头像图标，联系人带人形图标。 */
export function LinkChip({ link }: { link: TaskLink }) {
  const Icon = link.type === "company" ? Building2 : User;
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[13px]">
      <Icon className="size-3 text-muted-foreground" aria-hidden="true" />
      {link.name}
    </span>
  );
}

/** 关联记录列：没有关联记录显示「—」。 */
export function LinkChips({ links }: { links: TaskLink[] }) {
  if (links.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {links.map((link) => (
        <LinkChip key={`${link.type}:${link.id}`} link={link} />
      ))}
    </span>
  );
}
