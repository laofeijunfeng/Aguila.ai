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

export interface InlineRenameOptions {
  /** 允许清空（如公司域名）：空值照常保存。默认空值不保存，由调用方禁用保存并提示「不能为空」。 */
  allowEmpty?: boolean;
  /** 保存前的本地校验（如域名格式）：返回 false 不保存，提示由调用方按同一规则就近显示。 */
  validate?: (value: string) => boolean;
  /** 保存失败时交给它反馈（如 Toast）并保留编辑态，不再设置行内 error。 */
  onError?: (error: unknown) => void;
}

/**
 * 行内改名的状态机（design-system「行内编辑」）：显示 → 编辑 → 保存中 → 已保存 / 失败保留输入。
 * Esc 取消恢复原值；失焦不保存也不取消。空间 / 组织改名与客户档案的行内属性共用。
 */
export function useInlineRename(
  current: string,
  save: SaveName,
  { allowEmpty = false, validate, onError }: InlineRenameOptions = {},
): InlineRename {
  const [editing, setEditing] = useState(false);
  const [value, setValueState] = useState(current);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 同一帧内连按两次 Enter 时 state 还没来得及更新，用 ref 挡住并发提交
  const inFlight = useRef(false);

  /**
   * 改动输入时清掉上一次保存失败的原因：改完直接按 Enter 就能再存（AGI-4 审查发现，
   * 之前服务端报错后 Enter 一直被旧错误挡着，只能点「保存」）。
   */
  const setValue = useCallback((next: string) => {
    setValueState(next);
    setError(null);
  }, []);

  const start = useCallback(
    (initial?: string) => {
      setValueState(initial ?? current);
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
    const blocked = name === "" ? !allowEmpty : validate !== undefined && !validate(name);
    if (blocked || inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    try {
      await save(name);
      setEditing(false);
      setSaved(true);
      setError(null);
      return true;
    } catch (cause) {
      if (onError) {
        onError(cause);
      } else {
        setError(describeSaveError(cause));
      }
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }, [value, save, allowEmpty, validate, onError]);

  return { editing, value, saving, saved, error, start, cancel, setValue, submit };
}
