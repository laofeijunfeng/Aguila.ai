import { useCallback, useEffect, useId, useRef } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { SavedIndicator } from "@/features/organizations/InlineNameField";
import { useRefocusAfterEdit } from "@/features/organizations/useRefocusAfterEdit";
import { useInlineRename } from "@/features/organizations/useInlineRename";
import { cn } from "cn";

interface NotesEditorProps {
  /** 当前保存的备注。 */
  value: string;
  /** 保存；返回的 Promise 失败即保存失败。 */
  onSave: (notes: string) => Promise<void>;
}

/**
 * 备注块（design-system「对象列表页与记录页通用规则」多行文本）：
 * 显示态 = 标签「备注」+ 文本（空 →「未填」）+「编辑」(ghost sm)；
 * 编辑态 = Textarea +「Ctrl + Enter 保存，Esc 取消」+「取消」(ghost sm) +「保存」(primary sm)。
 * Ctrl/Cmd + Enter 保存、Esc 取消；保存中「保存中…」+ Spinner 并禁用；成功回显示态 +「已保存」；
 * 失败行内提示并保留输入；值没变直接回显示态，不发请求。状态机复用 useInlineRename。
 */
export function NotesEditor({ value, onSave }: NotesEditorProps) {
  const save = useCallback(
    (next: string) => (next === value ? Promise.resolve() : onSave(next)),
    [value, onSave],
  );
  const notes = useInlineRename(value, save, { allowEmpty: true });
  const editButton = useRef<HTMLButtonElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const notesId = useId();
  const errorId = `${notesId}-error`;
  useRefocusAfterEdit(notes.editing, editButton);
  // 保存失败后焦点回到输入框，键盘可以直接改了再按 Ctrl + Enter
  useEffect(() => {
    if (notes.error) textarea.current?.focus();
  }, [notes.error]);

  if (!notes.editing) {
    return (
      <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-2 border-t pt-3 sm:grid-cols-[88px_1fr_auto] sm:items-start">
        <span className="pt-2 text-[13px] font-medium">备注</span>
        <p
          className={cn(
            "min-h-15 rounded-md border px-3 py-2 whitespace-pre-wrap",
            value === "" && "text-muted-foreground",
          )}
        >
          {value === "" ? "未填" : value}
        </p>
        <span className="flex items-center gap-2">
          <Button
            ref={editButton}
            variant="ghost"
            size="sm"
            onClick={() => notes.start()}
            className="max-md:h-11"
          >
            编辑
          </Button>
          <SavedIndicator visible={notes.saved} />
        </span>
      </div>
    );
  }

  return (
    <Field data-invalid={notes.error ? true : undefined} className="mt-4 border-t pt-3">
      <FieldLabel htmlFor={notesId}>备注</FieldLabel>
      <Textarea
        ref={textarea}
        id={notesId}
        value={notes.value}
        onChange={(event) => notes.setValue(event.target.value)}
        disabled={notes.saving}
        autoFocus
        // 光标放到末尾：多行文本不该一打字就整体替换
        onFocus={(event) =>
          event.currentTarget.setSelectionRange(
            event.currentTarget.value.length,
            event.currentTarget.value.length,
          )
        }
        aria-invalid={notes.error ? true : undefined}
        aria-describedby={notes.error ? errorId : undefined}
        className="min-h-24"
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            if (!notes.saving) void notes.submit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            if (!notes.saving) notes.cancel();
          }
        }}
      />
      {notes.error && (
        <FieldError id={errorId} className="flex items-center gap-1.5 text-[13px]">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {notes.error}
        </FieldError>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-[13px] text-muted-foreground">
          Ctrl + Enter 保存，Esc 取消
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={notes.saving}
          onClick={notes.cancel}
          className="max-md:h-11"
        >
          取消
        </Button>
        <Button
          size="sm"
          disabled={notes.saving}
          onClick={() => void notes.submit()}
          className="max-md:h-11"
        >
          {notes.saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {notes.saving ? "保存中…" : "保存"}
        </Button>
      </div>
    </Field>
  );
}
