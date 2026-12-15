import { z } from "zod";
import { publicId } from "@/lib/public-id";

export const ORGANIZATIONS_PATH = "/api/organizations";
export const ORGANIZATION_PATH = "/api/organizations/current";
export const MEMBERS_PATH = "/api/organizations/current/members";
export const SESSION_SPACE_PATH = "/api/auth/me/space";
export const RENAME_HINT_PATH = "/api/auth/me/tips/rename-hint";

export const memberRoleSchema = z.enum(["admin", "member"]);
export type MemberRole = z.infer<typeof memberRoleSchema>;
const role = memberRoleSchema;

const organizationRef = z.object({ id: publicId("org"), name: z.string() });
/** 列表里的一个空间：isDefault 默认空间；isCurrent 当前会话所在的空间。 */
const spaceEntry = z.object({
  id: publicId("spc"),
  name: z.string(),
  isDefault: z.boolean(),
  isCurrent: z.boolean(),
});

/** GET /api/organizations/current：切换器菜单与组织设置页共用。 */
export const organizationOverviewSchema = z.object({
  organization: organizationRef,
  role,
  spaces: z.array(spaceEntry),
});
export type OrganizationOverview = z.infer<typeof organizationOverviewSchema>;

/** GET /api/organizations：我加入的全部组织（按加入时间升序），切换器菜单按它分组。 */
export const organizationListSchema = z.object({
  organizations: z.array(organizationRef.extend({ role, spaces: z.array(spaceEntry) })),
});
export type OrganizationSummary = z.infer<typeof organizationListSchema>["organizations"][number];

/**
 * 成员行。status=pending 是按邮箱预添加、对方还没登录的「待加入」：
 * id 前缀 pdm_，userId / joinedAt 为 null；正式成员 id 前缀 mem_。
 */
export const memberItemSchema = z.object({
  id: publicId("mem").or(publicId("pdm")),
  status: z.enum(["pending", "active"]),
  email: z.string(),
  userId: publicId("usr").nullable(),
  role,
  createdAt: z.string(),
  joinedAt: z.string().nullable(),
});
export type MemberItem = z.infer<typeof memberItemSchema>;

/** GET /api/organizations/current/members（仅管理员）：待加入在前（添加时间倒序），已加入按加入时间倒序。 */
export const memberListSchema = z.object({ members: z.array(memberItemSchema) });
export type MemberList = z.infer<typeof memberListSchema>;

/** POST / PATCH 成员接口的成功体。 */
export const memberResultSchema = z.object({ member: memberItemSchema });

export const organizationNameSchema = z.object({ id: publicId("org"), name: z.string() });
export const spaceNameSchema = z.object({ id: publicId("spc"), name: z.string() });

/** 名称规则与服务端一致：去首尾空白后 1–64 字符；重名允许。 */
export const NAME_MAX_LENGTH = 64;
