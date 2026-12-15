import { createContext } from "react";
import type { OrganizationOverview } from "./schema";

export type OverviewState =
  | { status: "loading" }
  | { status: "ready"; data: OrganizationOverview }
  | { status: "error"; message: string };

export interface OrganizationContextValue {
  state: OverviewState;
  /** 重新拉概览（改名成功后调用）；返回的 Promise 在这次拉取结束时才 resolve，无论成败。 */
  reload: () => Promise<void>;
}

export const OrganizationContext = createContext<OrganizationContextValue | null>(null);
