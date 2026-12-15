import type { ComponentProps } from "react";
import { Spinner } from "@/components/ui/spinner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { MemberItem } from "./schema";

interface RemoveMemberDialogProps {
  /** 要移除的成员；null 表示对话框关闭。 */
  member: MemberItem | null;
  organizationName: string;
  busy: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  /** 关闭后焦点去哪：取消回「⋯」，移除成功回输入框；由调用方决定。 */
  onCloseAutoFocus: ComponentProps<typeof AlertDialogContent>["onCloseAutoFocus"];
}

/**
 * 移除成员的二次确认（AGI-3 final-05）：打开时焦点在「取消」；移除中两个按钮禁用、
 * 确认按钮「移除中…」+ Spinner，Esc 与点遮罩都不关（onOpenChange 在进行中被忽略）。
 */
export function RemoveMemberDialog({
  member,
  organizationName,
  busy,
  onConfirm,
  onOpenChange,
  onCloseAutoFocus,
}: RemoveMemberDialogProps) {
  return (
    <AlertDialog
      open={member !== null}
      onOpenChange={(open) => {
        if (!busy) onOpenChange(open);
      }}
    >
      <AlertDialogContent className="sm:max-w-[400px]!" onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader className="gap-1">
          <AlertDialogTitle className="text-base">移除成员？</AlertDialogTitle>
          <AlertDialogDescription className="text-[13px]">
            移除后，{member?.email} 将无法再进入{organizationName}。已创建的数据会保留在空间里。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-1">
          <AlertDialogCancel variant="outline" size="sm" disabled={busy}>
            取消
          </AlertDialogCancel>
          <AlertDialogAction
            size="sm"
            disabled={busy}
            onClick={(event) => {
              // 自己控制关闭时机：等接口结束
              event.preventDefault();
              onConfirm();
            }}
          >
            {busy && <Spinner data-icon="inline-start" aria-hidden="true" />}
            {busy ? "移除中…" : "移除"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
