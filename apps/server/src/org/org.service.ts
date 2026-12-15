import { HttpStatus, Injectable } from "@nestjs/common";
import { ApiException } from "../common/api.exception.js";
import { DbService } from "../db/db.service.js";
import type { Pk, PublicId } from "../db/public-id.js";
import { OrgRepository } from "./org.repository.js";
import type { MemberList, NamedEntity, OrganizationOverview, SpaceSummary } from "./org.types.js";

/** 名称上限：库列是 text，这里给一个够用的上限，避免超长名撑破切换器与表格。 */
export const NAME_MAX_LENGTH = 64;
/** Q17=A：0.0.1 每个组织只能有一个空间；放开多空间时改这个上限与 createSpace 的守卫。 */
export const SPACE_LIMIT_PER_ORGANIZATION = 1;
export const SPACE_LIMIT_MESSAGE = "0.0.1 每个组织只能有一个空间";

type Actor = { userId: Pk; organizationId: Pk };

/** 组织与空间的业务规则：名称规范化、角色校验、单空间守卫都在这里；数据访问在 OrgRepository。 */
@Injectable()
export class OrgService {
  constructor(
    private readonly db: DbService,
    private readonly repository: OrgRepository,
  ) {}

  /** 切换器菜单与组织设置页用的概览；spaces 按组织过滤，isCurrent 来自会话。 */
  async getOverview(actor: Actor & { spaceId: Pk }): Promise<OrganizationOverview> {
    const [organization, rows, role] = await Promise.all([
      this.repository.findOrganization(this.db.db, actor.organizationId),
      this.repository.listSpaces(this.db.db, actor.organizationId),
      this.repository.findRole(this.db.db, actor),
    ]);
    if (!organization) {
      // 会话指向的组织已不存在：按未登录处理，前端会回登录页
      throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "请先登录");
    }
    return {
      organization: { id: organization.publicId, name: organization.name },
      role: role ?? "member",
      spaces: rows.map((row): SpaceSummary => ({
        id: row.publicId,
        name: row.name,
        isDefault: row.isDefault,
        isCurrent: row.id === actor.spaceId,
      })),
    };
  }

  async getMembers(organizationId: Pk): Promise<MemberList> {
    const rows = await this.repository.listMembers(this.db.db, organizationId);
    return {
      members: rows.map((row) => ({
        id: row.id,
        user: { id: row.userId, email: row.email },
        role: row.role,
        joinedAt: row.createdAt,
      })),
    };
  }

  /** 改组织名（Q2=A 仅管理员）。 */
  async renameOrganization(actor: Actor, rawName: string): Promise<NamedEntity<"org">> {
    const name = normalizeName(rawName, "组织名");
    await this.requireAdmin(actor);
    const row = await this.repository.updateOrganizationName(
      this.db.db,
      actor.organizationId,
      name,
    );
    return { id: row.publicId, name: row.name };
  }

  /** 改空间名（Q2=A 仅管理员）；空间必须属于当前组织，否则 404（不暴露别家空间是否存在）。 */
  async renameSpace(
    actor: Actor,
    spacePublicId: PublicId<"spc">,
    rawName: string,
  ): Promise<NamedEntity<"spc">> {
    const name = normalizeName(rawName, "空间名");
    await this.requireAdmin(actor);
    const space = await this.repository.findSpaceByPublicId(
      this.db.db,
      actor.organizationId,
      spacePublicId,
    );
    if (!space) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "请求的资源不存在");
    }
    const row = await this.repository.updateSpaceName(
      this.db.db,
      { organizationId: actor.organizationId, spaceId: space.id },
      name,
    );
    return { id: row.publicId, name: row.name };
  }

  /**
   * Q17=A：0.0.1 不开放第二个空间。接口存在是为了给出口径一致的拒绝（而不是 404）。
   * 守卫按「组织已有空间数」判断；0.0.1 每个组织恰好一个空间，所以这里恒拒绝。
   */
  async createSpace(actor: Actor, rawName: string): Promise<never> {
    normalizeName(rawName, "空间名");
    const existing = await this.repository.countSpaces(this.db.db, actor.organizationId);
    if (existing >= SPACE_LIMIT_PER_ORGANIZATION) {
      throw new ApiException(HttpStatus.CONFLICT, "SPACE_LIMIT_REACHED", SPACE_LIMIT_MESSAGE);
    }
    // 上限放开后这里才是真正的创建；在此之前不给任何绕过口径的出口
    throw new ApiException(HttpStatus.CONFLICT, "SPACE_LIMIT_REACHED", SPACE_LIMIT_MESSAGE);
  }

  private async requireAdmin(actor: Actor): Promise<void> {
    const role = await this.repository.findRole(this.db.db, actor);
    if (role !== "admin") {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "只有组织管理员可以修改名称");
    }
  }
}

/** 去首尾空白；空名拒绝（产品口径：名称不能为空；重名允许、不合并）。 */
function normalizeName(rawName: string, label: "组织名" | "空间名"): string {
  const name = rawName.trim();
  if (name.length === 0) {
    throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", `${label}不能为空`);
  }
  if (name.length > NAME_MAX_LENGTH) {
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      "VALIDATION_ERROR",
      `${label}最多 ${NAME_MAX_LENGTH} 个字符`,
    );
  }
  return name;
}
