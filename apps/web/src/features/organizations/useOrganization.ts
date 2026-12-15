import { useContext } from "react";
import { OrganizationContext, type OrganizationContextValue } from "./organization-context";

export function useOrganization(): OrganizationContextValue {
  const context = useContext(OrganizationContext);
  if (!context) {
    throw new Error("useOrganization 必须在 OrganizationProvider 内使用");
  }
  return context;
}
