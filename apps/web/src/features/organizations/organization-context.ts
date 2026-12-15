import { createContext } from "react";
import type { OrganizationOverview, OrganizationSummary } from "./schema";

export type OverviewState =
  | { status: "loading" }
  | { status: "ready"; data: OrganizationOverview }
  | { status: "error"; message: string };

export interface OrganizationContextValue {
  state: OverviewState;
  /** 重新拉概览与组织列表（改名 / 切换空间后调用）；返回的 Promise 在这次拉取结束时才 resolve，无论成败。 */
  reload: () => Promise<void>;
  /**
   * 切换器菜单的分组：我加入的全部组织（按加入时间升序）。列表还没回来或拉取失败时，
   * 退回会话里的当前组织一个分组，菜单里始终有当前空间。
   */
  organizations: OrganizationSummary[];
}

export const OrganizationContext = createContext<OrganizationContextValue | null>(null);
