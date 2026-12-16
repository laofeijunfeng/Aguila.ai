import { api } from "@/lib/api";
import {
  companyDuplicatesSchema,
  companyListSchema,
  companyResultSchema,
  COMPANIES_PATH,
  contactListSchema,
  contactResultSchema,
  CONTACTS_PATH,
  PEOPLE_PATH,
  personListSchema,
  type Company,
  type CompanyDuplicates,
  type Contact,
  type CreateCompanyInput,
  type CreateContactInput,
  type Person,
  type UpdateCompanyInput,
  type UpdateContactInput,
} from "./schema";

/** 把非空参数接到路径后面；空串不传（服务端把缺省与空串都当作「不过滤」）。 */
function withQuery(path: string, params: Record<string, string>): string {
  const pairs = Object.entries(params)
    .filter(([, value]) => value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return pairs.length > 0 ? `${path}?${pairs.join("&")}` : path;
}

/** GET /api/companies?q=：q trim 后按名称不分大小写子串匹配。 */
export function fetchCompanies(query: string, signal?: AbortSignal): Promise<Company[]> {
  return api(withQuery(COMPANIES_PATH, { q: query }), companyListSchema, { signal }).then(
    ({ value }) => value.companies,
  );
}

/** GET /api/companies/duplicates：同名 / 同域名只提示不拦；两者都为空时不必请求。 */
export function findCompanyDuplicates(
  name: string,
  domain: string,
  signal?: AbortSignal,
): Promise<CompanyDuplicates> {
  return api(withQuery(`${COMPANIES_PATH}/duplicates`, { name, domain }), companyDuplicatesSchema, {
    signal,
  }).then(({ value }) => value);
}

/** GET /api/companies/:id：不在本空间 → 404。 */
export function fetchCompany(id: string): Promise<Company> {
  return api(`${COMPANIES_PATH}/${id}`, companyResultSchema).then(({ value }) => value.company);
}

/** POST /api/companies → 201；规则违例 400，文案在 error.message。 */
export function createCompany(input: CreateCompanyInput): Promise<Company> {
  return api(COMPANIES_PATH, companyResultSchema, { method: "POST", body: input }).then(
    ({ value }) => value.company,
  );
}

/** PATCH /api/companies/:id：至少一个字段；值没变的字段不算变化。 */
export function updateCompany(id: string, patch: UpdateCompanyInput): Promise<Company> {
  return api(`${COMPANIES_PATH}/${id}`, companyResultSchema, {
    method: "PATCH",
    body: patch,
  }).then(({ value }) => value.company);
}

/** GET /api/contacts?q=&companyId=：q 匹配姓名 / 邮箱 / 所属公司名。 */
export function fetchContacts(
  filter: { query: string; companyId: string },
  signal?: AbortSignal,
): Promise<Contact[]> {
  return api(
    withQuery(CONTACTS_PATH, { q: filter.query, companyId: filter.companyId }),
    contactListSchema,
    { signal },
  ).then(({ value }) => value.contacts);
}

export function fetchContact(id: string): Promise<Contact> {
  return api(`${CONTACTS_PATH}/${id}`, contactResultSchema).then(({ value }) => value.contact);
}

/** POST /api/contacts → 201；companyId 不在本空间 → 404。 */
export function createContact(input: CreateContactInput): Promise<Contact> {
  return api(CONTACTS_PATH, contactResultSchema, { method: "POST", body: input }).then(
    ({ value }) => value.contact,
  );
}

/** PATCH /api/contacts/:id：companyId 为 null 表示改成无所属公司。 */
export function updateContact(id: string, patch: UpdateContactInput): Promise<Contact> {
  return api(`${CONTACTS_PATH}/${id}`, contactResultSchema, { method: "PATCH", body: patch }).then(
    ({ value }) => value.contact,
  );
}

/** GET /api/organizations/current/people：成员目录（按邮箱升序）。 */
export function fetchPeople(): Promise<Person[]> {
  return api(PEOPLE_PATH, personListSchema).then(({ value }) => value.people);
}
