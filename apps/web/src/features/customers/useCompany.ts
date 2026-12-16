import { fetchCompany } from "./api";
import { useRemoteRecord } from "./useRemote";

/** 一家公司（公司记录页）：404 / 格式错 → notFound；改字段成功后用 setData 就地更新。 */
export function useCompany(id: string) {
  return useRemoteRecord(id, fetchCompany, "无法加载这家公司，请稍后重试");
}
