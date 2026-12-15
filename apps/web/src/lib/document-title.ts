import { createContext, useContext, useEffect } from "react";

/**
 * 浏览器标题（design-system「应用壳与导航」）：空间页「{空间名} · Aguila」，设置页「设置 · {空间名} · Aguila」。
 * 名字变了标题跟着变，不刷新页面。
 *
 * 应用壳用 <DocumentTitleProvider title> 给默认标题；壳内的页面可以再用 useDocumentTitle 覆盖
 * （被拒页「组织设置 · …」、直达原组织「{组织名} · …」），覆盖者卸载后回到默认值。
 * 壳外（登录页、无组织页）没有 Provider，useDocumentTitle 直接写 document.title。
 */
const DocumentTitleOverride = createContext<((title: string | null) => void) | null>(null);

export function useDocumentTitle(title: string): void {
  const override = useContext(DocumentTitleOverride);
  useEffect(() => {
    if (!override) {
      document.title = title;
      return;
    }
    override(title);
    return () => override(null);
  }, [title, override]);
}

export { DocumentTitleOverride };
