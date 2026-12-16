import { fetchContact } from "./api";
import { useRemoteRecord } from "./useRemote";

/** 一个联系人（联系人记录页）：404 / 格式错 → notFound；改字段成功后用 setData 就地更新。 */
export function useContact(id: string) {
  return useRemoteRecord(id, fetchContact, "无法加载这个联系人，请稍后重试");
}
