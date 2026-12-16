import type { OrgRole } from "../auth/auth.types.js";
import type { PublicId } from "../db/public-id.js";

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
  /** 调用在当前组织的角色。 */
  role: OrgRole;
  spaces: SpaceSummary[];
}

/**
 * 成员列表的一行（AGI-3）：正式成员（id 前缀 mem_）或待加入记录（id 前缀 pdm_，邮箱已定、人还没来）。
 * 待加入的邮箱被对方用来登录后转成正式成员行。
 */
export interface MemberItem {
  id: PublicId<"mem"> | PublicId<"pdm">;
  status: "pending" | "active";
  email: string;
  /** 正式成员的用户对外 id；待加入时为 null。 */
  userId: PublicId<"usr"> | null;
  role: OrgRole;
  /** 添加到列表的时间（待加入记录 / 成员关系的创建时间）。 */
  createdAt: Date;
  /** 加入组织的时间（organization_members.created_at）；待加入时为 null。 */
  joinedAt: Date | null;
}

export interface MemberList {
  members: MemberItem[];
}

/** 添加 / 改角色接口的响应。 */
export interface MemberEnvelope {
  member: MemberItem;
}

/** GET /api/organizations：我加入的一个组织及其空间（0.0.1 每组织一个默认空间）。 */
export interface JoinedOrganization {
  id: PublicId<"org">;
  name: string;
  role: OrgRole;
  spaces: SpaceSummary[];
}

export interface JoinedOrganizationList {
  organizations: JoinedOrganization[];
}

/**
 * 成员目录的一行（AGI-4 Q3=A）：只有对外 id 与邮箱——选负责人、显示负责人邮箱需要的数据，
 * 不含角色、不含待加入；任何有组织的会话都可读（成员列表则仅管理员）。
 */
export interface Person {
  id: PublicId<"usr">;
  email: string;
}

/** GET /api/organizations/current/people：本组织全部正式成员，按邮箱升序。 */
export interface PersonList {
  people: Person[];
}

/** 改名响应：对外 id + 新名称。 */
export interface NamedEntity<K extends "org" | "spc"> {
  id: PublicId<K>;
  name: string;
}
