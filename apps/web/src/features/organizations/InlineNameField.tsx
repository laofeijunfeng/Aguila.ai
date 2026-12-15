import { useEffect, useRef } from "react";
import { CircleAlert, Check } from "lucide-react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "cn";
import { NAME_MAX_LENGTH } from "./schema";

interface InlineNameFieldProps {
  /** 用来拼 input / error 的 id，同一页面内唯一。 */
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  /** 清空或全空白时的提示，如「空间名不能为空」。 */
  emptyMessage: string;
  /** 服务端返回的失败提示；为 null 表示没有。 */
  error: string | null;
  saving: boolean;
  placeholder?: string;
  className?: string;
}

/** 行内改名的输入格：常显标签 + 预填全选的输入框 + 错误；保存 / 取消按钮由调用方放在同一行。 */
export function InlineNameField({
  id,
  label,
  value,
  onChange,
  onSave,
  onCancel,
  emptyMessage,
  error,
  saving,
  placeholder,
  className,
}: InlineNameFieldProps) {
  const errorId = `${id}-error`;
  const input = useRef<HTMLInputElement>(null);
  // 清空时立刻提示（不等点保存）；服务端错误优先显示
  const message = error ?? (value.trim() === "" ? emptyMessage : null);

  // 保存失败后焦点回到输入框，键盘可以直接改了再按 Enter
  useEffect(() => {
    if (error) input.current?.focus();
  }, [error]);

  return (
    <Field data-invalid={message ? true : undefined} className={cn("w-full", className)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        ref={input}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={saving}
        autoFocus
        // 进入编辑时预填旧名并全选：一打字就替换
        onFocus={(event) => event.currentTarget.select()}
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? errorId : undefined}
        placeholder={placeholder}
        maxLength={NAME_MAX_LENGTH}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (message === null && !saving) onSave();
          } else if (event.key === "Escape") {
            event.preventDefault();
            if (!saving) onCancel();
          }
        }}
      />
      {message && (
        <FieldError id={errorId} className="flex items-center gap-1.5 text-[13px]">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {message}
        </FieldError>
      )}
    </Field>
  );
}

/** 保存成功的就地反馈：勾 +「已保存」，13px muted-foreground；容器常驻，变化时读屏播报。 */
export function SavedIndicator({ visible }: { visible: boolean }) {
  return (
    <span aria-live="polite" data-testid="saved-indicator" data-visible={visible || undefined}>
      {visible && (
        <span className="inline-flex items-center gap-1 text-[13px] text-muted-foreground">
          <Check className="size-4" aria-hidden="true" />
          已保存
        </span>
      )}
    </span>
  );
}
