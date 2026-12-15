import { useEffect, useState, type ReactNode } from "react";
import { DocumentTitleOverride } from "@/lib/document-title";

/** 应用壳的默认标题；壳内页面的 useDocumentTitle 覆盖它，覆盖者卸载后回到默认值。 */
export function DocumentTitleProvider({ title, children }: { title: string; children: ReactNode }) {
  const [override, setOverride] = useState<string | null>(null);
  useEffect(() => {
    document.title = override ?? title;
  }, [override, title]);
  return (
    <DocumentTitleOverride.Provider value={setOverride}>{children}</DocumentTitleOverride.Provider>
  );
}
