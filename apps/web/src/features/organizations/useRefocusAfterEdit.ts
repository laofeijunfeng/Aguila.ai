import { useEffect, useRef, type RefObject } from "react";

/**
 * 行内编辑结束后把焦点还给「编辑 / 重命名」按钮。按钮只在显示态渲染，而 React 的提交可能晚于
 * 事件处理器里的任何同步代码，所以在提交之后（effect）再聚焦；首次挂载不聚焦。
 */
export function useRefocusAfterEdit(editing: boolean, button: RefObject<HTMLElement | null>): void {
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) {
      button.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing, button]);
}
