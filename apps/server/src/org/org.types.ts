import type { PublicId } from "../db/public-id.js";

/** 组织角色（Q18=A）：组织管理员 / 成员；空间不设单独角色。 */
export type OrgRole = "admin" | "member";

export interface SpaceSummary {
  id: PublicId<"spc">;
  name: string;
  isDefault: boolean;
  /** 会话当前所在空间（sessions.space_id）。 */
  isCurrent: boolean;
}

/** GET /api/organizations/current：切换器菜单与组织设置页共用。 */
export interface OrganizationOverview {
  organization: { id: PublicId<"org">; name: string };
  /** 调用者在当前组织的角色。 */
  role: OrgRole;
  spaces: SpaceSummary[];
}

export interface MemberSummary {
  id: PublicId<"mem">;
  user: { id: PublicId<"usr">; email: string };
  role: OrgRole;
  /** 加入组织的时间（organization_members.created_at）。 */
  joinedAt: Date;
}

export interface MemberList {
  members: MemberSummary[];
}

/** 改名响应：对外 id + 新名称。 */
export interface NamedEntity<K extends "org" | "spc"> {
  id: PublicId<K>;
  name: string;
}
