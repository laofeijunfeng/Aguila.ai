import { useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SavedIndicator } from "@/features/organizations/InlineNameField";
import { useRefocusAfterEdit } from "@/features/organizations/useRefocusAfterEdit";
import { toastError } from "@/lib/toast";
import { OwnerCell } from "./OwnerCell";
import type { OwnerRef, Person } from "./schema";

interface InlineOwnerSelectProps {
  /** 当前负责人；null = 负责人已被删（显示「—」，仍可指派）。 */
  owner: OwnerRef | null;
  /** 成员目录；null = 加载失败（此时点铅笔只提示，不打开下拉）。 */
  people: Person[] | null;
  /** 目录还在加载：铅笔先禁用，加载完就能点。 */
  peopleLoading?: boolean;
  /** 目录加载失败的提示；有它时点铅笔只提示这一句，不打开下拉。 */
  peopleError?: string | null;
  /** 改派：PATCH 成功后由调用方就地更新负责人。 */
  onSave: (ownerUserId: string) => Promise<void>;
}

/**
 * 记录页负责人的原位改派：显示态 = 负责人 + 铅笔「设置负责人」；点铅笔原位换成 Select
 * （打开时焦点在当前项，Enter 选中、Esc 取消）。选中后立刻保存，保存中下拉禁用；
 * 成功回显示态 +「已保存」，失败 Toast「无法修改负责人」并回到显示态。
 * 当前负责人已移出时下拉以「已移出成员」占位。
 */
export function InlineOwnerSelect({
  owner,
  people,
  peopleLoading = false,
  peopleError = null,
  onSave,
}: InlineOwnerSelectProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // 刚在下拉里选的人：保存期间触发器显示新值，而不是旧负责人
  const [picked, setPicked] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  // 下拉关着但还在保存也算编辑态：保存结束才回显示态并把焦点还给铅笔
  const editing = open || saving;
  useRefocusAfterEdit(editing, editButton);

  async function choose(ownerUserId: string) {
    if (ownerUserId === owner?.id) return;
    setPicked(ownerUserId);
    setSaving(true);
    try {
      await onSave(ownerUserId);
      setSaved(true);
    } catch {
      toastError("无法修改负责人", "请稍后重试。");
    } finally {
      setSaving(false);
      setPicked(null);
    }
  }

  if (!editing) {
    return (
      <>
        <OwnerCell owner={owner} size="lg" />
        <Button
          ref={editButton}
          variant="ghost"
          size="icon-sm"
          aria-label="设置负责人"
          disabled={peopleLoading}
          className="max-md:size-11"
          onClick={() => {
            if (people === null) {
              // 目录没加载出来：这是加载失败，不是保存失败，提示要说清楚
              if (peopleError !== null) {
                toastError(peopleError);
              } else {
                toastError("无法修改负责人", "请稍后重试。");
              }
              return;
            }
            setSaved(false);
            setOpen(true);
          }}
        >
          <Pencil aria-hidden="true" />
        </Button>
        <SavedIndicator visible={saved} />
      </>
    );
  }

  return (
    <Select
      open={open}
      onOpenChange={setOpen}
      value={picked ?? (owner && !owner.removed ? owner.id : "")}
      onValueChange={(value) => void choose(value)}
      disabled={saving}
    >
      <SelectTrigger
        size="sm"
        aria-label="负责人"
        className="min-w-0 max-md:h-11!"
        disabled={saving}
      >
        <SelectValue placeholder="已移出成员" />
      </SelectTrigger>
      <SelectContent>
        {(people ?? []).map((person) => (
          <SelectItem key={person.id} value={person.id}>
            <OwnerCell owner={{ id: person.id, email: person.email, removed: false }} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
