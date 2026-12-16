import { fetchContacts } from "./api";
import type { Contact } from "./schema";
import { useRemoteList, type ListFetcher } from "./useRemote";

const fetchContactRows: ListFetcher<Contact> = (query, companyId, signal) =>
  fetchContacts({ query, companyId }, signal);

/** 联系人列表：联系人页带搜索词；公司记录页的联系人 tab 按 companyId 过滤（scope）。 */
export function useContacts({
  query = "",
  companyId = "",
}: { query?: string; companyId?: string } = {}) {
  return useRemoteList(fetchContactRows, {
    query,
    scope: companyId,
    failureMessage: "无法加载联系人列表，请稍后重试",
  });
}
