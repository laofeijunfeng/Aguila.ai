import type { FormEvent, ReactNode, RefObject } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

interface FormDialogProps {
  title: string;
  description: string;
  children: ReactNode;
  submitting: boolean;
  submitDisabled: boolean;
  /** 主按钮文案，如「新建公司」；提交中换成 busyLabel。 */
  submitLabel: string;
  busyLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** 打开时焦点落在它上面（首个必填字段）。 */
  initialFocus: RefObject<HTMLElement | null>;
  /** 打开对话框的按钮：关闭后焦点回到它。 */
  opener: RefObject<HTMLElement | null>;
  /** 打开它的按钮已不在（空态按钮随列表变化卸载）时焦点回到这里。 */
  /** 打开它的按钮已不在（空态按钮随列表变化卸载）时焦点回到这里。 */
  fallbackFocus: RefObject<HTMLElement | null>;
  /**
   * 有弹层叠在对话框上（如字段里的可搜下拉）时为 true：这时 Esc 只关弹层，不关对话框，
   * 否则用户想收起下拉却把填了一半的表单全丢了。
   */
  escapeBlocked?: boolean;
}

/**
 * 新建对话框共用外壳（新建公司 / 新建联系人，design-system「对象列表页与记录页通用规则」）：
 * 520px、标题 + 说明、右上关闭（sr-only「关闭」）、字段区、右对齐「取消」+ 主按钮。
 * 打开时焦点在首个字段，关闭后回到触发按钮；提交中所有控件禁用、主按钮「…中…」+ Spinner，
 * Esc 与点遮罩都关不掉。
 */
export function FormDialog({
  title,
  description,
  children,
  submitting,
  submitDisabled,
  submitLabel,
  busyLabel,
  onSubmit,
  initialFocus,
  opener,
  fallbackFocus,
  escapeBlocked = false,
}: FormDialogProps) {
  return (
    <DialogContent
      className="sm:max-w-[520px]"
      showCloseButton={false}
      onOpenAutoFocus={(event) => {
        // 默认聚焦内容里第一个可聚焦元素（关闭钮）；改为首个字段
        event.preventDefault();
        initialFocus.current?.focus();
      }}
      onEscapeKeyDown={(event) => {
        if (submitting || escapeBlocked) event.preventDefault();
      }}
      onInteractOutside={(event) => {
        if (submitting) event.preventDefault();
      }}
      onCloseAutoFocus={(event) => {
        // 没有 DialogTrigger（页头与空态两个按钮都能打开），焦点由这里决定
        event.preventDefault();
        const target = opener.current?.isConnected ? opener.current : fallbackFocus.current;
        target?.focus();
      }}
    >
      <DialogClose asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={submitting}
          className="absolute top-3 right-3 text-muted-foreground hover:text-foreground max-md:size-11"
        >
          <X aria-hidden="true" />
          <span className="sr-only">关闭</span>
        </Button>
      </DialogClose>
      {/* noValidate：格式问题用自己的行内提示，不让浏览器再弹气泡 */}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <DialogHeader className="gap-1 pr-8">
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription className="text-[13px]">{description}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter className="mt-1">
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={submitting}>
              取消
            </Button>
          </DialogClose>
          <Button type="submit" disabled={submitDisabled || submitting}>
            {submitting && <Spinner data-icon="inline-start" aria-hidden="true" />}
            {submitting ? busyLabel : submitLabel}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
