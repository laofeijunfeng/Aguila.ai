import { toast } from "sonner";

/**
 * 统一 Toast：右下角、带关闭按钮、错误提示不自动消失（design-system「反馈」）。
 * 唯一例外：任务勾选完成的提示约 6 秒后自动消失（AGI-5 定稿口径），调用方显式传 duration。
 * action 只用于完成提示的「撤销」（AGI-5）。
 */
const options = { duration: Infinity, closeButton: true } as const;

export interface ToastActionOptions {
  duration?: number;
  action?: { label: string; onClick: () => void };
}

export function toastError(title: string, description?: string): string | number {
  return toast.error(title, { ...options, description });
}

export function toastSuccess(
  title: string,
  description?: string,
  overrides?: ToastActionOptions,
): string | number {
  return toast.success(title, { ...options, description, ...overrides });
}

export function toastInfo(title: string, description?: string): string | number {
  return toast.info(title, { ...options, description });
}

/** 收掉一条提示（完成提示点了「撤销」后不再留着）。 */
export function dismissToast(id: string | number): void {
  toast.dismiss(id);
}
