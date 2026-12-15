import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { initialOf } from "@/lib/initial";
import { SettingsCard } from "@/features/settings/SettingsCard";
import { LoadError, SkeletonRow } from "./LoadError";
import { useMembers } from "./useMembers";

/** 加入时间按浏览器本地时区显示为 YYYY-MM-DD（设计稿示例 2026-12-15）。 */
function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const ROLE_LABEL = { admin: "组织管理员", member: "成员" } as const;

/** 设置 › 组织设置 › 成员：只读表「成员 / 角色 / 加入时间」；0.0.1 只有创建者一行，没有「添加成员」（R22）。 */
export function MembersCard() {
  const { state, recheck } = useMembers();

  return (
    <SettingsCard
      title="成员"
      description="成员登录后直接进入组织的默认空间。"
      tight
      busy={state.status === "loading"}
    >
      <Table>
        <TableCaption className="sr-only">组织成员</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>成员</TableHead>
            <TableHead>角色</TableHead>
            <TableHead>加入时间</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {state.status === "loading" && (
            <TableRow>
              <SkeletonRow cells={3} avatar />
            </TableRow>
          )}
          {state.status === "error" && (
            <TableRow>
              <TableCell colSpan={3}>
                <LoadError message={state.message} onRetry={recheck} />
              </TableCell>
            </TableRow>
          )}
          {state.status === "ready" &&
            state.data.members.map((member) => (
              <TableRow key={member.id} data-testid="member-row">
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <Avatar className="size-7">
                      <AvatarFallback className="text-xs font-medium">
                        {initialOf(member.user.email)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="font-medium">{member.user.email}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{ROLE_LABEL[member.role]}</Badge>
                </TableCell>
                <TableCell>{formatDate(member.joinedAt)}</TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </SettingsCard>
  );
}
