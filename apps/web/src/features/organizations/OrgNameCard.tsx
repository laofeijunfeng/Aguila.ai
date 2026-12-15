import { useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/useSession";
import { SettingsCard } from "@/features/settings/SettingsCard";
import { renameOrganization } from "./api";
import { InlineNameField, SavedIndicator } from "./InlineNameField";
import { LoadError } from "./LoadError";
import { RenameActions } from "./RenameActions";
import { useInlineRename } from "./useInlineRename";
import { useRefocusAfterEdit } from "./useRefocusAfterEdit";
import { useOrganization } from "./useOrganization";

/** 设置 › 组织设置 › 组织名称：当前名 +「编辑」→ 行内编辑 + 显式保存（仅组织管理员）。 */
export function OrgNameCard() {
  const { state, reload } = useOrganization();
  const { refresh } = useSession();
  const data = state.status === "ready" ? state.data : null;
  const editButton = useRef<HTMLButtonElement>(null);

  const save = useCallback(
    async (name: string) => {
      await renameOrganization(name);
      // 切换器上的组织名来自会话；概览在这里刷新
      await Promise.all([reload(), refresh()]);
    },
    [reload, refresh],
  );
  const rename = useInlineRename(data?.organization.name ?? "", save);

  // 取消或保存成功回到显示态后，焦点回到「编辑」
  useRefocusAfterEdit(rename.editing, editButton);
  function cancelEdit() {
    rename.cancel();
  }

  return (
    <SettingsCard
      title="组织名称"
      description="显示在空间切换器和组织中。"
      busy={state.status === "loading" || rename.saving}
    >
      {state.status === "loading" && (
        <div className="h-5 w-40 animate-pulse rounded-md bg-muted" aria-hidden="true" />
      )}
      {state.status === "error" && (
        <LoadError message={state.message} onRetry={() => void reload()} />
      )}
      {data &&
        (rename.editing ? (
          <div className="flex flex-wrap items-start gap-2">
            <InlineNameField
              id="organization-name"
              className="w-80 max-w-full"
              label="组织名称"
              placeholder="输入组织名称"
              value={rename.value}
              onChange={rename.setValue}
              onSave={() => void rename.submit()}
              onCancel={cancelEdit}
              emptyMessage="组织名不能为空"
              error={rename.error}
              saving={rename.saving}
            />
            {/* 按钮与输入框对齐：字段标签行高 20px + 间距 8px */}
            <div className="pt-7">
              <RenameActions
                saving={rename.saving}
                saveDisabled={rename.value.trim() === ""}
                onSave={() => void rename.submit()}
                onCancel={cancelEdit}
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span data-testid="organization-name">{data.organization.name}</span>
            <SavedIndicator visible={rename.saved} />
            {data.role === "admin" && (
              <Button
                ref={editButton}
                size="sm"
                variant="outline"
                onClick={() => rename.start(data.organization.name)}
              >
                编辑
              </Button>
            )}
          </div>
        ))}
    </SettingsCard>
  );
}
