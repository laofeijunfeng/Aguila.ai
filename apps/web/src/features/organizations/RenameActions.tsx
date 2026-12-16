import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

interface RenameActionsProps {
  saving: boolean;
  /** 名称去空白后为空时禁用保存（空值不让存，但输入不丢）。 */
  saveDisabled: boolean;
  onSave: () => void;
  onCancel: () => void;
  /** 追加到两个按钮上的类（如窄屏把 36px 提到 44px）。 */
  className?: string;
}

/** 行内改名的「保存 / 取消」：保存中显示「保存中…」+ Spinner，输入与按钮都禁用。 */
export function RenameActions({
  saving,
  saveDisabled,
  onSave,
  onCancel,
  className,
}: RenameActionsProps) {
  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={saveDisabled || saving} onClick={onSave} className={className}>
        {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
        {saving ? "保存中…" : "保存"}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={saving}
        onClick={onCancel}
        className={className}
      >
        取消
      </Button>
    </div>
  );
}
