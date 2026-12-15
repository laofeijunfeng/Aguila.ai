import { z } from "zod";
import { api } from "@/lib/api";
import {
  MEMBERS_PATH,
  memberListSchema,
  ORGANIZATION_PATH,
  organizationNameSchema,
  organizationOverviewSchema,
  RENAME_HINT_PATH,
  spaceNameSchema,
  type MemberList,
  type OrganizationOverview,
} from "./schema";

export function fetchOverview(): Promise<OrganizationOverview> {
  return api(ORGANIZATION_PATH, organizationOverviewSchema).then(({ value }) => value);
}

export function fetchMembers(): Promise<MemberList> {
  return api(MEMBERS_PATH, memberListSchema).then(({ value }) => value);
}

/** 改组织名（仅组织管理员）。 */
export function renameOrganization(name: string): Promise<{ id: string; name: string }> {
  return api(ORGANIZATION_PATH, organizationNameSchema, { method: "PATCH", body: { name } }).then(
    ({ value }) => value,
  );
}

/** 改空间名（仅组织管理员）；spaceId 是对外 id，必须属于当前组织。 */
export function renameSpace(spaceId: string, name: string): Promise<{ id: string; name: string }> {
  return api(`/api/spaces/${spaceId}`, spaceNameSchema, { method: "PATCH", body: { name } }).then(
    ({ value }) => value,
  );
}

/** 把「组织名和空间名都可以修改」提示记为已看过（幂等，204）。 */
export function markRenameHintSeen(): Promise<void> {
  return api(RENAME_HINT_PATH, z.undefined(), { method: "PUT" }).then(() => undefined);
}
