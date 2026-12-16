import { fetchPeople } from "./api";
import { useRemoteRecord } from "./useRemote";

const fetchDirectory = () => fetchPeople();

/** 成员目录（新建公司选负责人、改负责人）：一页拉一次，失败后 retry 重拉。 */
export function usePeople() {
  return useRemoteRecord("people", fetchDirectory, "无法加载成员目录，请稍后重试");
}
