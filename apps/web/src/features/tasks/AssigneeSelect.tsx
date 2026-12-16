import { Sparkles } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "cn";
import { initialOf } from "@/lib/initial";
import type { Person } from "@/features/customers/schema";
import { ASSIGNEE_ASSISTANT, ASSIGNEE_NONE } from "./schema";

/** 成员选项：头像 + 邮箱 +（当前用户）「（你）」；已移出 = 虚线头像 +「已移出成员」。 */
function PersonOption({
  person,
  currentUserId,
  removed = false,
}: {
  person: Person;
  currentUserId?: string;
  removed?: boolean;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar className={cn("size-5", removed && "border border-dashed bg-background")}>
        <AvatarFallback
          className={cn("text-xs font-medium", removed && "bg-background text-muted-foreground")}
        >
          {initialOf(person.email)}
        </AvatarFallback>
      </Avatar>
      <span className={cn("truncate", removed && "text-muted-foreground")}>
        {removed ? "已移出成员" : person.email}
      </span>
      {!removed && person.id === currentUserId && (
        <span className="text-muted-foreground">（你）</span>
      )}
    </span>
  );
}

interface AssigneeSelectProps {
  id?: string;
  /** "none" | "assistant" | usr_… */
  value: string;
  onChange: (value: string) => void;
  people: Person[] | null;
  currentUserId?: string;
  /** 当前选中的成员不在成员目录里时用它显示「已移出成员」（与 people 二选一）。 */
  removedUser?: { id: string; email: string } | null;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

/**
 * 指派人下拉（AGI-5）：成员（按邮箱）、助理（徽章 + 说明「保存后不触发运行」）、不指派（未指派）。
 * 选中的 usr_ 不在目录里 → 虚线头像 +「已移出成员」。Trigger 高度 44px。
 */
export function AssigneeSelect({
  id,
  value,
  onChange,
  people,
  currentUserId,
  removedUser = null,
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: AssigneeSelectProps) {
  const directory = people ?? [];
  const selectedPerson = directory.find((person) => person.id === value) ?? null;
  const isMemberValue = value !== ASSIGNEE_NONE && value !== ASSIGNEE_ASSISTANT;
  const fallbackRemoved =
    isMemberValue && selectedPerson === null ? (removedUser ?? { id: value, email: "" }) : null;

  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        className={cn("w-full data-[size=default]:h-11", className)}
      >
        <SelectValue>
          {selectedPerson ? (
            <PersonOption person={selectedPerson} currentUserId={currentUserId} />
          ) : fallbackRemoved ? (
            <PersonOption
              person={{ id: fallbackRemoved.id, email: fallbackRemoved.email }}
              removed
            />
          ) : value === ASSIGNEE_ASSISTANT ? (
            <Badge variant="secondary">
              <Sparkles aria-hidden="true" />
              助理
            </Badge>
          ) : (
            <span className="text-muted-foreground">未指派</span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>助理</SelectLabel>
          <SelectItem value={ASSIGNEE_ASSISTANT}>
            <Badge variant="secondary">
              <Sparkles aria-hidden="true" />
              助理
            </Badge>
            <span className="text-muted-foreground">保存后不触发运行</span>
          </SelectItem>
        </SelectGroup>
        {directory.length > 0 && (
          <SelectGroup>
            <SelectLabel>成员</SelectLabel>
            {directory.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                <PersonOption person={person} currentUserId={currentUserId} />
              </SelectItem>
            ))}
          </SelectGroup>
        )}
        <SelectGroup>
          <SelectLabel>不指派</SelectLabel>
          <SelectItem value={ASSIGNEE_NONE}>
            <span className="text-muted-foreground">未指派</span>
          </SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
