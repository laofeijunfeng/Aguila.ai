import { describe, expect, it } from "vitest";
import type { Company, Contact } from "../schema";
import { compareName, sortCompanies, sortContacts } from "./sort";

const owner = (email: string) => ({ id: `usr_${email.length}a`, email, removed: false });

function company(id: string, name: string, extra: Partial<Company> = {}): Company {
  return {
    id,
    name,
    domain: "",
    notes: "",
    owner: null,
    lastActivityAt: "2026-12-16T00:00:00.000Z",
    createdAt: "2026-12-01T00:00:00.000Z",
    ...extra,
  };
}

function contact(id: string, name: string, companyName: string | null): Contact {
  return {
    id,
    name,
    email: "",
    phone: "",
    jobTitle: "",
    company:
      companyName === null
        ? null
        : { id: `cmp_${companyName.length}`, name: companyName, domain: "" },
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("compareName", () => {
  it("中文按拼音（白 < 东 < 黄 < 上 < 星 < 云），数字按数值，不区分大小写", () => {
    expect(["云帆", "星河", "上海", "黄河", "东方", "白雪"].sort(compareName)).toEqual([
      "白雪",
      "东方",
      "黄河",
      "上海",
      "星河",
      "云帆",
    ]);
    expect(["公司10", "公司2"].sort(compareName)).toEqual(["公司2", "公司10"]);
    expect(compareName("Acme", "acme")).toBe(0);
  });
});

describe("sortCompanies", () => {
  const rows = [
    company("cmp_0000000000000003", "云帆物流"),
    company("cmp_0000000000000001", "白雪"),
    company("cmp_0000000000000002", "东方"),
  ];

  it("默认按名称升序，desc 只反转主键", () => {
    expect(sortCompanies(rows, { key: "name", dir: "asc" }).map((c) => c.name)).toEqual([
      "白雪",
      "东方",
      "云帆物流",
    ]);
    expect(sortCompanies(rows, { key: "name", dir: "desc" }).map((c) => c.name)).toEqual([
      "云帆物流",
      "东方",
      "白雪",
    ]);
    // 不改原数组
    expect(rows[0]?.name).toBe("云帆物流");
  });

  it("按负责人邮箱排：没有负责人的永远排最后，升序降序都一样", () => {
    const withOwners = [
      company("cmp_0000000000000001", "丙", { owner: owner("chenmo@example.com") }),
      company("cmp_0000000000000002", "甲", { owner: null }),
      company("cmp_0000000000000003", "乙", { owner: owner("linxiao@example.com") }),
    ];
    expect(sortCompanies(withOwners, { key: "owner", dir: "asc" }).map((c) => c.name)).toEqual([
      "丙",
      "乙",
      "甲",
    ]);
    expect(sortCompanies(withOwners, { key: "owner", dir: "desc" }).map((c) => c.name)).toEqual([
      "乙",
      "丙",
      "甲",
    ]);
  });

  it("按最近活动时间排：按时间数值，desc 最新在前", () => {
    const withTime = [
      company("cmp_0000000000000001", "甲", { lastActivityAt: "2026-12-15T10:00:00.000Z" }),
      company("cmp_0000000000000002", "乙", { lastActivityAt: "2026-12-16T10:00:00.000Z" }),
      company("cmp_0000000000000003", "丙", { lastActivityAt: "2026-12-14T10:00:00.000Z" }),
    ];
    expect(
      sortCompanies(withTime, { key: "lastActivityAt", dir: "desc" }).map((c) => c.name),
    ).toEqual(["乙", "甲", "丙"]);
    expect(
      sortCompanies(withTime, { key: "lastActivityAt", dir: "asc" }).map((c) => c.name),
    ).toEqual(["丙", "甲", "乙"]);
  });

  it("主键相等：再按名称升序、最后按 id 升序兜底（不受方向影响）", () => {
    const tied = [
      company("cmp_0000000000000009", "乙", { owner: owner("same@example.com") }),
      company("cmp_0000000000000003", "乙", { owner: owner("same@example.com") }),
      company("cmp_0000000000000005", "甲", { owner: owner("same@example.com") }),
    ];
    const expected = ["cmp_0000000000000005", "cmp_0000000000000003", "cmp_0000000000000009"];
    expect(sortCompanies(tied, { key: "owner", dir: "desc" }).map((c) => c.id)).toEqual(expected);
    expect(sortCompanies(tied, { key: "lastActivityAt", dir: "desc" }).map((c) => c.id)).toEqual(
      expected,
    );
  });
});

describe("sortContacts", () => {
  it("按姓名拼音排；按所属公司排时无公司的排最后，方向不影响它", () => {
    const rows = [
      contact("ctc_0000000000000003", "王芳", "云帆物流"),
      contact("ctc_0000000000000001", "白雪", null),
      contact("ctc_0000000000000002", "东方", "白雪公司"),
    ];
    expect(sortContacts(rows, { key: "name", dir: "asc" }).map((c) => c.name)).toEqual([
      "白雪",
      "东方",
      "王芳",
    ]);
    expect(sortContacts(rows, { key: "company", dir: "asc" }).map((c) => c.name)).toEqual([
      "东方",
      "王芳",
      "白雪",
    ]);
    expect(sortContacts(rows, { key: "company", dir: "desc" }).map((c) => c.name)).toEqual([
      "王芳",
      "东方",
      "白雪",
    ]);
  });
});
