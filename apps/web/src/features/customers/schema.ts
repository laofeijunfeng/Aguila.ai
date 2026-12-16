import { z } from "zod";
import { publicId } from "@/lib/public-id";

export const COMPANIES_PATH = "/api/companies";
export const CONTACTS_PATH = "/api/contacts";
/** 成员目录：任何有组织的会话可读，只给 { id, email }（新建公司选负责人、改负责人用）。 */
export const PEOPLE_PATH = "/api/organizations/current/people";

/** 与服务端一致的长度上限：名称去首尾空白后 1–64；备注不 trim、≤ 2000；电话 ≤ 32；职位 ≤ 64。 */
export const NAME_MAX_LENGTH = 64;
export const NOTES_MAX_LENGTH = 2000;
export const PHONE_MAX_LENGTH = 32;
export const JOB_TITLE_MAX_LENGTH = 64;

/** 列表与同名提示里的公司：id 前缀 cmp_。 */
const companyRef = z.object({ id: publicId("cmp"), name: z.string(), domain: z.string() });
export type CompanyRef = z.infer<typeof companyRef>;

/** 负责人：用户只有邮箱（AGI-3 Q4=A）；removed = 已不是本组织正式成员。 */
const ownerRef = z.object({ id: publicId("usr"), email: z.string(), removed: z.boolean() });
export type OwnerRef = z.infer<typeof ownerRef>;

/** 公司：owner 为 null 只在用户被删后出现。 */
export const companySchema = z.object({
  id: publicId("cmp"),
  name: z.string(),
  domain: z.string(),
  notes: z.string(),
  owner: ownerRef.nullable(),
  /** ISO 8601；公司自身字段、它的联系人的任何新建或修改，以及关联任务的删除（AGI-5），都会刷新。 */
  lastActivityAt: z.string(),
  createdAt: z.string(),
});
export type Company = z.infer<typeof companySchema>;

/** 联系人：一级对象，可以不属于任何公司。 */
export const contactSchema = z.object({
  id: publicId("ctc"),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  jobTitle: z.string(),
  company: companyRef.nullable(),
  createdAt: z.string(),
});
export type Contact = z.infer<typeof contactSchema>;

/** GET /api/companies?q=：本空间全部，不分页。 */
export const companyListSchema = z.object({ companies: z.array(companySchema) });

/** POST / PATCH 公司的成功体。 */
export const companyResultSchema = z.object({ company: companySchema });

/** GET /api/companies/duplicates?name=&domain=：名称完全相同（区分大小写）、域名小写后完全相同。 */
export const companyDuplicatesSchema = z.object({
  byName: z.array(companyRef),
  byDomain: z.array(companyRef),
});
export type CompanyDuplicates = z.infer<typeof companyDuplicatesSchema>;

/** GET /api/contacts?q=&companyId=：本空间全部，不分页。 */
export const contactListSchema = z.object({ contacts: z.array(contactSchema) });

/** POST / PATCH 联系人的成功体。 */
export const contactResultSchema = z.object({ contact: contactSchema });

const personSchema = z.object({ id: publicId("usr"), email: z.string() });
export type Person = z.infer<typeof personSchema>;

/** GET /api/organizations/current/people：按邮箱升序。 */
export const personListSchema = z.object({ people: z.array(personSchema) });

/** POST /api/companies：名称必填；ownerUserId 缺省 = 当前用户。 */
export interface CreateCompanyInput {
  name: string;
  domain?: string;
  ownerUserId?: string;
  notes?: string;
}

/** PATCH /api/companies/:id：只带要改的字段（未提供的不动）。 */
export type UpdateCompanyInput = Partial<CreateCompanyInput>;

/** POST /api/contacts：姓名必填。 */
export interface CreateContactInput {
  name: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  companyId?: string;
}

/** PATCH /api/contacts/:id：companyId 为 null 表示改成无所属公司。 */
export interface UpdateContactInput {
  name?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  companyId?: string | null;
}
