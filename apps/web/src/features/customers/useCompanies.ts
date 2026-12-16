import { fetchCompanies } from "./api";
import type { Company } from "./schema";
import { useRemoteList, type ListFetcher } from "./useRemote";

const fetchCompanyRows: ListFetcher<Company> = (query, _scope, signal) =>
  fetchCompanies(query, signal);

/** 客户列表（plan B4）：搜索词防抖、请求中保留上一批行；新建成功后用 setRows 插入。 */
export function useCompanies(query: string) {
  return useRemoteList(fetchCompanyRows, {
    query,
    failureMessage: "无法加载客户列表，请稍后重试",
  });
}
