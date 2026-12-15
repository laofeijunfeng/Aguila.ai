import { z } from "zod";
import { publicId } from "@/lib/public-id";

export const ORGANIZATION_PATH = "/api/organizations/current";
export const MEMBERS_PATH = "/api/organizations/current/members";
export const RENAME_HINT_PATH = "/api/auth/me/tips/rename-hint";

const role = z.enum(["admin", "member"]);

/** GET /api/organizations/current：切换器菜单与组织设置页共用。 */
export const organizationOverviewSchema = z.object({
  organization: z.object({ id: publicId("org"), name: z.string() }),
  role,
  spaces: z.array(
    z.object({
      id: publicId("spc"),
      name: z.string(),
      isDefault: z.boolean(),
      isCurrent: z.boolean(),
    }),
  ),
});
export type OrganizationOverview = z.infer<typeof organizationOverviewSchema>;

export const memberListSchema = z.object({
  members: z.array(
    z.object({
      id: publicId("mem"),
      user: z.object({ id: publicId("usr"), email: z.string() }),
      role,
      joinedAt: z.string(),
    }),
  ),
});
export type MemberList = z.infer<typeof memberListSchema>;

export const organizationNameSchema = z.object({ id: publicId("org"), name: z.string() });
export const spaceNameSchema = z.object({ id: publicId("spc"), name: z.string() });

/** 名称规则与服务端一致：去首尾空白后 1–64 字符；重名允许。 */
export const NAME_MAX_LENGTH = 64;
