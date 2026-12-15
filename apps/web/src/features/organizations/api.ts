import { z } from "zod";
import { api } from "@/lib/api";
import { sessionInfoSchema, type SessionInfo } from "@/features/auth/schema";
import {
  MEMBERS_PATH,
  memberListSchema,
  memberResultSchema,
  type MemberItem,
  type MemberList,
  type MemberRole,
  ORGANIZATIONS_PATH,
  ORGANIZATION_PATH,
  organizationListSchema,
  organizationNameSchema,
  organizationOverviewSchema,
  type OrganizationOverview,
  type OrganizationSummary,
  RENAME_HINT_PATH,
  SESSION_SPACE_PATH,
  spaceNameSchema,
} from "./schema";

export function fetchOverview(): Promise<OrganizationOverview> {
  return api(ORGANIZATION_PATH, organizationOverviewSchema).then(({ value }) => value);
}

export function fetchMyOrganizations(): Promise<OrganizationSummary[]> {
  return api(ORGANIZATIONS_PATH, organizationListSchema).then(({ value }) => value.organizations);
}

export function fetchMembers(): Promise<MemberList> {
  return api(MEMBERS_PATH, memberListSchema).then(({ value }) => value);
}

/** 把会话切到另一个空间（必须是本人的成员组织）。不是成员 → 403 NOT_A_MEMBER，details 带 `organizationName`。 */
export function switchSpace(spaceId: string): Promise<SessionInfo> {
  return api(SESSION_SPACE_PATH, sessionInfoSchema, { method: "PUT", body: { spaceId } }).then(
    ({ value }) => value,
  );
}

/** 无组织会话建个人组织 + 默认空间并进入（仅无组织会话可用，已有组织 → 409）。 */
export function createOrganization(): Promise<SessionInfo> {
  return api(ORGANIZATIONS_PATH, sessionInfoSchema, { method: "POST" }).then(({ value }) => value);
}

/** 按邮箱添加成员（仅组织管理员）：对方还没登录时得到一条「待加入」；已是成员 → 409 ALREADY_MEMBER。 */
export function addMember(email: string): Promise<MemberItem> {
  return api(MEMBERS_PATH, memberResultSchema, { method: "POST", body: { email } }).then(
    ({ value }) => value.member,
  );
}

/** 改角色（仅组织管理员）：唯一管理员降级 → 409 LAST_ADMIN。待加入行也能改，登录时按新角色转正。 */
export function updateMemberRole(memberId: string, role: MemberRole): Promise<MemberItem> {
  return api(`${MEMBERS_PATH}/${memberId}`, memberResultSchema, {
    method: "PATCH",
    body: { role },
  }).then(({ value }) => value.member);
}

/** 移除成员或待加入（仅组织管理员）：删自己 → 409 CANNOT_REMOVE_SELF；成功 204，对方在该组织的会话同时失效。 */
export function removeMember(memberId: string): Promise<void> {
  return api(`${MEMBERS_PATH}/${memberId}`, z.undefined(), { method: "DELETE" }).then(
    () => undefined,
  );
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
