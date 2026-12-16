import type { PublicId } from "../db/public-id.js";
import type { ActivityRow } from "../db/schema/index.js";

/** 负责人引用：用户对外 id + 邮箱（0.0.1 只显示邮箱）。removed = 已不是当前组织的正式成员，读时判断。 */
export interface OwnerRef {
  id: PublicId<"usr">;
  email: string;
  removed: boolean;
}

/** 公司：列表行、单条读取与写入响应是同一个形状。 */
export interface Company {
  id: PublicId<"cmp">;
  name: string;
  domain: string;
  notes: string;
  /** null 只在负责人用户被删后出现。 */
  owner: OwnerRef | null;
  /** 最近活动时间 = activities 里本公司最新一条事件的 occurred_at。 */
  lastActivityAt: Date;
  createdAt: Date;
}

/** 同名 / 同域名提示与联系人的所属公司共用的精简引用。 */
export interface CompanyRef {
  id: PublicId<"cmp">;
  name: string;
  domain: string;
}

/** 联系人：一级对象，可以不属于任何公司。 */
export interface Contact {
  id: PublicId<"ctc">;
  name: string;
  email: string;
  phone: string;
  jobTitle: string;
  company: CompanyRef | null;
  createdAt: Date;
}

export interface CompanyList {
  companies: Company[];
}

export interface CompanyEnvelope {
  company: Company;
}

export interface CompanyDuplicates {
  byName: CompanyRef[];
  byDomain: CompanyRef[];
}

export interface ContactList {
  contacts: Contact[];
}

export interface ContactEnvelope {
  contact: Contact;
}

/** 公司的可写字段；创建时 name 必填。PATCH 只带要改的字段（undefined = 不动）。 */
export interface CompanyFields {
  name?: string;
  /** 空串 = 没有域名。 */
  domain?: string;
  /** 负责人的用户对外 id；创建时缺省为当前用户。 */
  ownerUserId?: PublicId<"usr">;
  notes?: string;
}

export interface CreateCompanyInput extends CompanyFields {
  name: string;
}

export type UpdateCompanyInput = CompanyFields;

/** 联系人的可写字段；创建时 name 必填。 */
export interface ContactFields {
  name?: string;
  /** 空串 = 没有邮箱。 */
  email?: string;
  phone?: string;
  jobTitle?: string;
}

export interface CreateContactInput extends ContactFields {
  name: string;
  companyId?: PublicId<"cmp">;
}

export interface UpdateContactInput extends ContactFields {
  /** null = 改成无所属公司。 */
  companyId?: PublicId<"cmp"> | null;
}

export type ActivityAction = ActivityRow["action"];
export type ActivitySource = ActivityRow["source"];
