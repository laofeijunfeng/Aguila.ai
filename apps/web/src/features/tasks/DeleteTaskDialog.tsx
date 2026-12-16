import { useState, type ComponentProps } from "react";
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
import { Spinner } from "@/components/ui/spinner";
import { toastError } from "@/lib/toast";
import { deleteTask } from "./api";

interface DeleteTaskDialogProps {
  open: boolean;
  /** 要删除的任务；null 表示没有（对话框关闭）。 */
  task: { id: string; title: string } | null;
  onOpenChange: (open: boolean) => void;
  /** 删除成功：把 id 交给调用方从列表里移除。 */
  onDeleted: (id: string) => void;
  /** 关闭后焦点去哪；默认交给 AlertDialog 的处理。 */
  onCloseAutoFocus?: ComponentProps<typeof AlertDialogContent>["onCloseAutoFocus"];
}

/**
 * 删除任务的二次确认（AGI-5 final-06）：打开时焦点在「取消」，说明写清后果；
 * 删除中两个按钮禁用、确认按钮「删除中…」+ Spinner，Esc 与点遮罩都不关。
 */
export function DeleteTaskDialog({
  open,
  task,
  onOpenChange,
  onDeleted,
  onCloseAutoFocus,
}: DeleteTaskDialogProps) {
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (busy || task === null) return;
    setBusy(true);
    try {
      await deleteTask(task.id);
      onDeleted(task.id);
      onOpenChange(false);
    } catch {
      toastError("无法删除任务", "请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <AlertDialogContent className="sm:max-w-[400px]!" onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader className="gap-1">
          <AlertDialogTitle className="text-base">删除任务？</AlertDialogTitle>
          <AlertDialogDescription className="text-[13px]">
            删除后，「{task?.title ?? ""}」会从到期视图、任务列表和关联的记录里消失。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-1">
          <AlertDialogCancel variant="outline" size="sm" disabled={busy}>
            取消
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={(event) => {
              // 自己控制关闭时机：等接口结束
              event.preventDefault();
              void confirm();
            }}
          >
            {busy && <Spinner data-icon="inline-start" aria-hidden="true" />}
            {busy ? "删除中…" : "删除"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
