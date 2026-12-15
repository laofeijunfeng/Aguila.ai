import { toast } from "sonner";

/** 统一 Toast：右下角、带关闭按钮、不自动消失（design-system「反馈」）。 */
const options = { duration: Infinity, closeButton: true } as const;

export function toastError(title: string, description?: string): string | number {
  return toast.error(title, { ...options, description });
}

export function toastSuccess(title: string, description?: string): string | number {
  return toast.success(title, { ...options, description });
}

export function toastInfo(title: string, description?: string): string | number {
  return toast.info(title, { ...options, description });
}
