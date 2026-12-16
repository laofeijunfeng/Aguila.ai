import { HttpStatus, Injectable } from "@nestjs/common";
import type { AuthContext, OrgRole } from "../auth/auth.types.js";
import { AuthRepository } from "../auth/auth.repository.js";
import { personalOrganizationName } from "../auth/auth.service.js";
import { SessionService, sessionInfoOf } from "../auth/session.service.js";
import type { OrgSessionInfo } from "../auth/auth.types.js";
import { ApiException } from "../common/api.exception.js";
import { DbService } from "../db/db.service.js";
import type { Pk, PublicId } from "../db/public-id.js";
import { isPendingMemberId, OrgRepository, type MemberItemId } from "./org.repository.js";
import type {
  JoinedOrganizationList,
  MemberEnvelope,
  MemberList,
  NamedEntity,
  OrganizationOverview,
  PersonList,
  SpaceSummary,
} from "./org.types.js";

/** 名称上限：库列是 text，这里给一个够用的上限，避免超长名撑破切换器与表格。 */
export const NAME_MAX_LENGTH = 64;
/** Q17=A：0.0.1 每个组织只能有一个空间；放开多空间时改这个上限与 createSpace 的守卫。 */
export const SPACE_LIMIT_PER_ORGANIZATION = 1;
export const SPACE_LIMIT_MESSAGE = "0.0.1 每个组织只能有一个空间";
/** AGI-3：接口拒绝时直接给用户看的中文文案（前端不再改写）。 */
export const ADMIN_REQUIRED_MESSAGE = "需要组织管理员";
export const ALREADY_MEMBER_MESSAGE = "这个邮箱已是组织成员";
export const LAST_ADMIN_MESSAGE = "组织至少保留一个管理员";
export const CANNOT_REMOVE_SELF_MESSAGE = "不能移除自己。";
export const ALREADY_IN_ORGANIZATION_MESSAGE = "你已在一个组织里";
/** AGI-2 已定稿的改名拒绝文案（e2e 钉住），与成员管理的「需要组织管理员」并存。 */
const RENAME_ADMIN_REQUIRED_MESSAGE = "只有组织管理员可以修改名称";

type Actor = { userId: Pk; organizationId: Pk };

/** pg 唯一约束冲突（23505）：并发添加同一邮箱时由唯一索引兜底，service 把它翻译成「已是成员」。 */
const isUniqueViolation = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }
  const cause: unknown = error.cause;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
};
/** 组织 / 空间 / 成员的业务规则：名称规范化、角色校验、单空间守卫、成员管理都在这里；数据访问在 OrgRepository。 */
@Injectable()
export class OrgService {
  constructor(
    private readonly db: DbService,
    private readonly repository: OrgRepository,
    private readonly authRepository: AuthRepository,
    private readonly sessions: SessionService,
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

  /** 我加入的全部组织（AGI-3 Q5=A 切换器按组织分组）；按加入时间升序，isCurrent 来自会话。 */
  async listMyOrganizations(actor: Actor & { spaceId: Pk }): Promise<JoinedOrganizationList> {
    const memberships = await this.authRepository.listMemberships(this.db.db, actor.userId);
    return {
      organizations: memberships.map((membership) => ({
        id: membership.organization.publicId,
        name: membership.organization.name,
        role: membership.role,
        spaces: [
          {
            id: membership.space.publicId,
            name: membership.space.name,
            isDefault: membership.space.isDefault,
            isCurrent: membership.space.id === actor.spaceId,
          },
        ],
      })),
    };
  }

  /** 成员列表仅组织管理员可读（AGI-3 Q7=A：页面都不让进，接口没有理由开放）。 */
  async getMembers(actor: Actor): Promise<MemberList> {
    await this.requireAdmin(actor);
    return { members: await this.repository.listMemberItems(this.db.db, actor.organizationId) };
  }

  /**
   * AGI-4 Q3=A：成员目录——选负责人、显示负责人邮箱的数据来源。任何有组织的会话都可读；
   * 只给对外 id 与邮箱，不含角色、不含待加入（成员列表仍仅管理员）。
   */
  async listPeople(actor: Actor): Promise<PersonList> {
    return { people: await this.repository.listPeople(this.db.db, actor.organizationId) };
  }

  /**
   * AGI-3 Q1=A：按邮箱添加成员 → 待加入行；对方用该邮箱登录时转成正式成员。
   * 「已是成员」只按本组织判断（正式成员 + 待加入记录）；邮箱在别的组织不影响添加。
   */
  async addMember(actor: Actor, rawEmail: string): Promise<MemberEnvelope> {
    const email = rawEmail.trim().toLowerCase();
    await this.requireAdmin(actor);
    const lookup = { organizationId: actor.organizationId, email };
    const existing =
      (await this.repository.findMemberByEmail(this.db.db, lookup)) ??
      (await this.repository.findPendingByEmail(this.db.db, lookup));
    if (existing) {
      throw new ApiException(HttpStatus.CONFLICT, "ALREADY_MEMBER", ALREADY_MEMBER_MESSAGE);
    }
    try {
      const record = await this.repository.insertPendingMember(this.db.db, {
        organizationId: actor.organizationId,
        email,
        role: "member",
      });
      return { member: record.item };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiException(HttpStatus.CONFLICT, "ALREADY_MEMBER", ALREADY_MEMBER_MESSAGE);
      }
      throw error;
    }
  }

  /**
   * AGI-3 Q3=A：改角色即时生效（可逆，不二次确认）。改完组织必须仍有管理员——唯一管理员不能把自己降为成员。
   * 待加入行改的是对方转正时拿到的角色。
   */
  async updateMemberRole(
    actor: Actor,
    memberId: MemberItemId,
    role: OrgRole,
  ): Promise<MemberEnvelope> {
    await this.requireAdmin(actor);
    const record = await this.repository.findMemberRecord(
      this.db.db,
      actor.organizationId,
      memberId,
    );
    if (!record) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "请求的资源不存在");
    }
    const ids = { organizationId: actor.organizationId, id: record.pk };
    if (isPendingMemberId(memberId)) {
      await this.repository.updatePendingRole(this.db.db, ids, role);
      return { member: { ...record.item, role } };
    }
    if (
      role === "member" &&
      record.item.role === "admin" &&
      (await this.repository.countAdmins(this.db.db, actor.organizationId)) <= 1
    ) {
      throw new ApiException(HttpStatus.CONFLICT, "LAST_ADMIN", LAST_ADMIN_MESSAGE);
    }
    await this.repository.updateMemberRole(this.db.db, ids, role);
    return { member: { ...record.item, role } };
  }

  /**
   * AGI-3 Q5=A：移除成员（或待加入记录）。同一事务里删掉对方在本组织的会话，别的组织的会话不动；
   * 已建的数据留在空间里。不能移除自己（组织至少保留一个管理员）。
   */
  async removeMember(actor: Actor, memberId: MemberItemId): Promise<void> {
    await this.requireAdmin(actor);
    const record = await this.repository.findMemberRecord(
      this.db.db,
      actor.organizationId,
      memberId,
    );
    if (!record) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "请求的资源不存在");
    }
    const ids = { organizationId: actor.organizationId, id: record.pk };
    if (isPendingMemberId(memberId)) {
      await this.repository.deletePending(this.db.db, ids);
      return;
    }
    if (record.userPk === actor.userId) {
      throw new ApiException(HttpStatus.CONFLICT, "CANNOT_REMOVE_SELF", CANNOT_REMOVE_SELF_MESSAGE);
    }
    await this.db.db.transaction(async (tx) => {
      await this.repository.deleteMember(tx, ids);
      // userPk 在正式成员行上恒非空；收窄只为类型完整
      if (record.userPk !== null) {
        await this.repository.deleteSessionsOfMember(tx, {
          userId: record.userPk,
          organizationId: actor.organizationId,
        });
      }
    });
  }

  /** AGI-3 Q2=A：无组织会话的「创建组织」——按 Q15=A 规则建个人组织 + 默认空间，并把当前会话绑进去。 */
  async createPersonalOrganization(auth: AuthContext): Promise<OrgSessionInfo> {
    if (auth.organizationId !== null) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        "ALREADY_IN_ORGANIZATION",
        ALREADY_IN_ORGANIZATION_MESSAGE,
      );
    }
    const membership = await this.db.db.transaction(async (tx) => {
      const created = await this.authRepository.createPersonalOrganization(
        tx,
        auth.userId,
        personalOrganizationName(auth.info.user.email),
      );
      await this.sessions.retarget(tx, auth.sessionId, {
        organizationId: created.organization.id,
        spaceId: created.space.id,
      });
      await this.authRepository.updateLastSpace(tx, auth.userId, created.space.id);
      return created;
    });
    return sessionInfoOf(
      {
        id: auth.info.user.id,
        email: auth.info.user.email,
        renameHintSeen: auth.info.tips.renameHintSeen,
      },
      membership.organization,
      membership.space,
    );
  }

  /** 改组织名（Q2=A 仅管理员）。 */
  async renameOrganization(actor: Actor, rawName: string): Promise<NamedEntity<"org">> {
    const name = normalizeName(rawName, "组织名");
    await this.requireAdmin(actor, RENAME_ADMIN_REQUIRED_MESSAGE);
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
    await this.requireAdmin(actor, RENAME_ADMIN_REQUIRED_MESSAGE);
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

  private async requireAdmin(actor: Actor, message = ADMIN_REQUIRED_MESSAGE): Promise<void> {
    const role = await this.repository.findRole(this.db.db, actor);
    if (role !== "admin") {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", message);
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
