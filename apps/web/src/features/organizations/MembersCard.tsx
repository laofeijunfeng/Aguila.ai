import { useRef, useState } from "react";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSpaceSession } from "@/features/auth/useSession";
import { ApiError } from "@/lib/api";
import { toastError } from "@/lib/toast";
import { SettingsCard } from "@/features/settings/SettingsCard";
import { AddMemberField } from "./AddMemberField";
import { LoadError, SkeletonRow } from "./LoadError";
import { MemberRow } from "./MemberRow";
import { RemoveMemberDialog } from "./RemoveMemberDialog";
import { removeMember, updateMemberRole } from "./api";
import type { MemberItem, MemberRole } from "./schema";
import { useMembers } from "./useMembers";
import { useOrganization } from "./useOrganization";
import { useTransient } from "./useTransient";

/** 改角色成功后「已更新」停留的时间。 */
const UPDATED_MS = 2000;
const SKELETON_ROWS = 3;

/**
 * 设置 › 组织设置 › 成员（AGI-3）：卡头右侧「添加成员」输入框 + 四列表（成员 / 角色 / 加入时间 / 操作）。
 * 添加成功的新行置顶并短暂高亮；行尾「⋯」改角色（行内「已更新」）/ 移除（AlertDialog 二次确认）。
 * 列表只拉一次，之后的增改删都用接口返回的结果就地更新。
 */
export function MembersCard() {
  const me = useSpaceSession();
  const { state: overview } = useOrganization();
  const { state, recheck, setMembers } = useMembers();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<MemberItem | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  const [updatedId, markUpdated] = useTransient<string>(UPDATED_MS);
  // 最近一次高亮：{ id, token }，token 每次递增，同一行再次命中也能重新高亮
  const [flash, setFlash] = useState<{ id: string; token: number } | null>(null);
  const flashToken = useRef(0);
  const removedId = useRef<string | null>(null);
  const emailInput = useRef<HTMLInputElement>(null);

  const members = state.status === "ready" ? state.members : [];
  const userId = me?.user.id;
  const userEmail = me?.user.email;
  const isSelf = (member: MemberItem) =>
    member.userId === userId ||
    (member.status === "pending" && member.email.toLowerCase() === userEmail?.toLowerCase());
  const adminCount = members.filter((m) => m.status === "active" && m.role === "admin").length;
  const organizationName = overview.status === "ready" ? overview.data.organization.name : "";

  function flashRow(id: string) {
    flashToken.current += 1;
    setFlash({ id, token: flashToken.current });
  }

  function changeRole(member: MemberItem, role: MemberRole) {
    if (busyId !== null) return;
    setBusyId(member.id);
    updateMemberRole(member.id, role)
      .then((result) => {
        setMembers((prev) => prev.map((m) => (m.id === result.id ? result : m)));
        markUpdated(member.id);
      })
      .catch(() => toastError("无法修改角色", "请稍后重试"))
      .finally(() => setBusyId(null));
  }

  async function confirmRemove() {
    if (!removing || removingBusy) return;
    const target = removing;
    setRemovingBusy(true);
    try {
      await removeMember(target.id);
      setMembers((prev) => prev.filter((m) => m.id !== target.id));
      removedId.current = target.id;
    } catch (error) {
      if (error instanceof ApiError && error.code === "CANNOT_REMOVE_SELF") {
        toastError("无法移除", "不能移除自己。");
      } else {
        toastError("无法移除成员", "请稍后重试");
      }
    } finally {
      setRemovingBusy(false);
      setRemoving(null);
    }
  }

  return (
    <SettingsCard
      title="成员"
      description="成员登录后直接进入组织的默认空间。"
      aside={
        <AddMemberField
          inputRef={emailInput}
          onAdded={(member) => {
            setMembers((prev) => [member, ...prev]);
            flashRow(member.id);
          }}
          onDuplicate={(email) => {
            const existing = members.find((m) => m.email === email);
            if (existing) flashRow(existing.id);
          }}
        />
      }
      tight
      busy={state.status === "loading" || removingBusy}
    >
      <Table>
        <TableCaption className="sr-only">组织成员</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>成员</TableHead>
            <TableHead>角色</TableHead>
            <TableHead>加入时间</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">操作</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {state.status === "loading" &&
            Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <TableRow key={index}>
                <SkeletonRow cells={4} avatar />
              </TableRow>
            ))}
          {state.status === "error" && (
            <TableRow>
              <TableCell colSpan={4}>
                <LoadError message={state.message} onRetry={recheck} />
              </TableCell>
            </TableRow>
          )}
          {state.status === "ready" &&
            members.map((member) => {
              const self = isSelf(member);
              return (
                <MemberRow
                  key={member.id}
                  member={member}
                  isSelf={self}
                  // 组织只剩自己一个管理员：这一行既不能降级也不能移除，干脆不给「⋯」
                  canManage={!(self && member.role === "admin" && adminCount === 1)}
                  flashToken={flash?.id === member.id ? flash.token : 0}
                  updated={updatedId === member.id}
                  busy={busyId === member.id}
                  onRoleChange={changeRole}
                  onRemove={setRemoving}
                />
              );
            })}
        </TableBody>
      </Table>
      <RemoveMemberDialog
        member={removing}
        organizationName={organizationName}
        busy={removingBusy}
        onConfirm={() => void confirmRemove()}
        onOpenChange={(open) => {
          if (!open && !removingBusy) setRemoving(null);
        }}
        onCloseAutoFocus={(event) => {
          // 取消或失败：那一行还在，Radix 默认把焦点还给「⋯」
          if (removedId.current === null) return;
          // 移除成功：「⋯」已经不在了，回到「添加成员」输入框
          event.preventDefault();
          removedId.current = null;
          emailInput.current?.focus();
        }}
      />
    </SettingsCard>
  );
}
