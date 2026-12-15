import { useCallback, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/useSession";
import { SettingsCard } from "@/features/settings/SettingsCard";
import { initialOf } from "@/lib/initial";
import { renameSpace } from "./api";
import { CurrentSpaceStatus } from "./CurrentSpaceStatus";
import { InlineNameField, SavedIndicator } from "./InlineNameField";
import { LoadError, SkeletonRow } from "./LoadError";
import { RenameActions } from "./RenameActions";
import { useInlineRename } from "./useInlineRename";
import { useRefocusAfterEdit } from "./useRefocusAfterEdit";
import { useOrganization } from "./useOrganization";

const DESCRIPTION =
  "客户、任务、对象、文件、视图、流程、上下文、模型配置与用量都只属于所在空间。0.0.1 每个组织只有一个空间。";

/**
 * 设置 › 组织设置 › 空间：一行 = 首字块 + 名称 + Badge「默认空间」/「当前空间」/「重命名」。
 * 行内改名：Enter 保存、Esc 取消、失焦不触发；空名保存禁用并提示；成功就地「已保存」并同步切换器与标题。
 */
export function SpacesCard() {
  const { state, reload } = useOrganization();
  const { refresh } = useSession();
  const data = state.status === "ready" ? state.data : null;
  // 正在改名 / 刚保存的那一行（0.0.1 只有一行，但按 id 记，列表变长也不用改）
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = data?.spaces.find((space) => space.id === activeId) ?? null;
  const renameButton = useRef<HTMLButtonElement>(null);

  const save = useCallback(
    async (name: string) => {
      if (!active) return;
      await renameSpace(active.id, name);
      // 切换器文字、菜单项、浏览器标题都来自会话里的空间名；概览刷新空间表
      await Promise.all([reload(), refresh()]);
    },
    [active, reload, refresh],
  );
  const rename = useInlineRename(active?.name ?? "", save);

  // 取消或保存成功回到显示态后，焦点回到「重命名」
  useRefocusAfterEdit(rename.editing, renameButton);
  function cancelEdit() {
    rename.cancel();
    setActiveId(null);
  }

  return (
    <SettingsCard
      title="空间"
      description={DESCRIPTION}
      tight
      busy={state.status === "loading" || rename.saving}
    >
      {state.status === "error" && (
        <div className="px-4 py-3">
          <LoadError message={state.message} onRetry={() => void reload()} />
        </div>
      )}
      {data && data.spaces.length === 0 && (
        <Empty className="px-4 py-6">
          <EmptyHeader>
            <EmptyTitle>还没有空间</EmptyTitle>
            <EmptyDescription>空间会在首次登录时自动创建。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {(state.status === "loading" || (data && data.spaces.length > 0)) && (
        <Table>
          <TableCaption className="sr-only">空间列表</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.status === "loading" && (
              <TableRow>
                <SkeletonRow cells={3} />
              </TableRow>
            )}
            {data &&
              data.spaces.map((space) =>
                rename.editing && active?.id === space.id ? (
                  <TableRow key={space.id} data-testid="space-row-editing">
                    <TableCell>
                      <InlineNameField
                        id="space-name"
                        className="w-80 max-w-full"
                        label="空间名"
                        value={rename.value}
                        onChange={rename.setValue}
                        onSave={() => void rename.submit()}
                        onCancel={cancelEdit}
                        emptyMessage="空间名不能为空"
                        error={rename.error}
                        saving={rename.saving}
                      />
                    </TableCell>
                    <TableCell>
                      <CurrentSpaceStatus isCurrent={space.isCurrent} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end">
                        <RenameActions
                          saving={rename.saving}
                          saveDisabled={rename.value.trim() === ""}
                          onSave={() => void rename.submit()}
                          onCancel={cancelEdit}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={space.id} data-testid="space-row">
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border text-sm font-semibold text-foreground"
                        >
                          {initialOf(space.name)}
                        </span>
                        <span className="grid leading-tight">
                          <span className="flex items-center gap-2 font-medium">
                            <span data-testid="space-name">{space.name}</span>
                            {space.isDefault && <Badge variant="secondary">默认空间</Badge>}
                          </span>
                          <SavedIndicator visible={rename.saved && activeId === space.id} />
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <CurrentSpaceStatus isCurrent={space.isCurrent} />
                    </TableCell>
                    <TableCell className="text-right">
                      {data.role === "admin" && (
                        <Button
                          ref={renameButton}
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setActiveId(space.id);
                            rename.start(space.name);
                          }}
                        >
                          重命名
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ),
              )}
          </TableBody>
        </Table>
      )}
    </SettingsCard>
  );
}
