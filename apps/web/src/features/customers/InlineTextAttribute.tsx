import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { CircleAlert, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SavedIndicator } from "@/features/organizations/InlineNameField";
import { RenameActions } from "@/features/organizations/RenameActions";
import { useRefocusAfterEdit } from "@/features/organizations/useRefocusAfterEdit";
import { useInlineRename } from "@/features/organizations/useInlineRename";

interface InlineTextAttributeProps {
  /** 用来拼 input / error 的 id，同一页面内唯一。 */
  id: string;
  /** 编辑态的常显标签，如「名称」「域名」。 */
  label: string;
  /** 当前保存的值。 */
  value: string;
  /** 保存（已 trim、已通过本地校验）；返回的 Promise 失败即保存失败。 */
  onSave: (value: string) => Promise<void>;
  /** 显示态的内容：标题 / 链接 / 文本 /「未填」。 */
  display: ReactNode;
  /** 铅笔按钮的可访问名，如「编辑名称」。 */
  editLabel: string;
  /** 不能为空：空值时保存禁用并提示这句话（如「公司名称不能为空」）；不传 = 可清空。 */
  emptyMessage?: string;
  /** 本地校验（如域名、邮箱格式）：不通过时保存禁用并提示。 */
  validation?: { isValid: (value: string) => boolean; message: string };
  /** 传入后保存失败交给它反馈（Toast）并保留输入；不传则行内 FieldError（4xx 用服务端原话）。 */
  onError?: (error: unknown) => void;
  placeholder?: string;
  maxLength?: number;
  type?: "text" | "email" | "tel";
}

/**
 * 记录页的单行属性行内编辑（design-system「行内编辑」）：显示态 = 值 + 铅笔（+「已保存」）；
 * 点铅笔 → Field（常显标签 + 预填全选聚焦的输入框）+「保存」「取消」。
 * Enter 保存、Esc 取消、失焦不触发；保存中输入与按钮禁用；成功回显示态 +「已保存」；
 * 值没变直接回显示态，不发请求。状态机复用 useInlineRename。
 */
export function InlineTextAttribute({
  id,
  label,
  value,
  onSave,
  display,
  editLabel,
  emptyMessage,
  validation,
  onError,
  placeholder,
  maxLength,
  type = "text",
}: InlineTextAttributeProps) {
  const save = useCallback(
    (next: string) => (next === value ? Promise.resolve() : onSave(next)),
    [value, onSave],
  );
  const rename = useInlineRename(value, save, {
    allowEmpty: emptyMessage === undefined,
    validate: validation?.isValid,
    onError,
  });
  const editButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // 取消或保存成功回到显示态后，焦点回到铅笔
  useRefocusAfterEdit(rename.editing, editButton);
  // 保存失败后焦点回到输入框，键盘可以直接改了再按 Enter
  useEffect(() => {
    if (rename.error) input.current?.focus();
  }, [rename.error]);

  const errorId = `${id}-error`;
  const draft = rename.value.trim();
  // 本地校验随输入实时显示并挡住保存；服务端错误在下一次保存 / 取消前优先显示
  const localError =
    draft === ""
      ? (emptyMessage ?? null)
      : validation && !validation.isValid(draft)
        ? validation.message
        : null;
  const message = rename.error ?? localError;

  if (!rename.editing) {
    return (
      <>
        {display}
        <Button
          ref={editButton}
          variant="ghost"
          size="icon-sm"
          aria-label={editLabel}
          className="max-md:size-11"
          onClick={() => rename.start()}
        >
          <Pencil aria-hidden="true" />
        </Button>
        <SavedIndicator visible={rename.saved} />
      </>
    );
  }

  return (
    <Field data-invalid={message ? true : undefined} className="w-full">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={input}
          id={id}
          type={type}
          value={rename.value}
          onChange={(event) => rename.setValue(event.target.value)}
          disabled={rename.saving}
          autoFocus
          // 进入编辑时预填旧值并全选：一打字就替换
          onFocus={(event) => event.currentTarget.select()}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? errorId : undefined}
          placeholder={placeholder}
          maxLength={maxLength}
          className="min-w-40 flex-1"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (message === null && !rename.saving) void rename.submit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              if (!rename.saving) rename.cancel();
            }
          }}
        />
        <RenameActions
          saving={rename.saving}
          saveDisabled={localError !== null}
          onSave={() => void rename.submit()}
          onCancel={rename.cancel}
          className="max-md:h-11"
        />
      </div>
      {message && (
        <FieldError id={errorId} className="flex items-center gap-1.5 text-[13px]">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {message}
        </FieldError>
      )}
    </Field>
  );
}
