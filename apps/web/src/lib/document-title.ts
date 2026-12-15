import { useEffect } from "react";

/**
 * 浏览器标题（design-system「应用壳与导航」）：空间页「{空间名} · Aguila」，设置页「设置 · {空间名} · Aguila」。
 * 名字变了标题跟着变，不刷新页面。
 */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
