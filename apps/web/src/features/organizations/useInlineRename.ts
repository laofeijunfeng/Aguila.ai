import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/lib/api";

export type SaveName = (name: string) => Promise<void>;

/** 保存失败时给用户看的一句话：4xx 用服务端原话（空名 / 没权限），其余统一「保存失败，请稍后重试」。 */
export function describeSaveError(error: unknown): string {
  if (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 401 &&
    error.status !== 404
  ) {
    return error.message;
  }
  return "保存失败，请稍后重试";
}

export interface InlineRename {
  editing: boolean;
  value: string;
  saving: boolean;
  /** 上一次保存成功后为 true，直到下一次进入编辑；「已保存」靠它显示。 */
  saved: boolean;
  error: string | null;
  /** 进入编辑；传入 initial 时预填它（列表里点「重命名」时就是那一行的名字）。 */
  start: (initial?: string) => void;
  cancel: () => void;
  setValue: (value: string) => void;
  /** 去首尾空白后保存；返回是否成功（失败时保留输入与错误）。 */
  submit: () => Promise<boolean>;
}

/**
 * 行内改名的状态机（design-system「行内编辑」）：显示 → 编辑 → 保存中 → 已保存 / 失败保留输入。
 * Esc 取消恢复原值；失焦不保存也不取消。
 */
export function useInlineRename(current: string, save: SaveName): InlineRename {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(current);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 同一帧内连按两次 Enter 时 state 还没来得及更新，用 ref 挡住并发提交
  const inFlight = useRef(false);

  const start = useCallback(
    (initial?: string) => {
      setValue(initial ?? current);
      setError(null);
      setSaved(false);
      setEditing(true);
    },
    [current],
  );

  const cancel = useCallback(() => {
    setEditing(false);
    setError(null);
  }, []);

  const submit = useCallback(async (): Promise<boolean> => {
    const name = value.trim();
    if (name === "" || inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    try {
      await save(name);
      setEditing(false);
      setSaved(true);
      setError(null);
      return true;
    } catch (cause) {
      setError(describeSaveError(cause));
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }, [value, save]);

  return { editing, value, saving, saved, error, start, cancel, setValue, submit };
}
