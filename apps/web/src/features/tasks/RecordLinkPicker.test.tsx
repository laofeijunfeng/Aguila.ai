import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RecordLinkPicker } from "./RecordLinkPicker";
import {
  mockRoutes,
  jsonResponse,
  COMPANIES,
  CONTACTS,
  STAR_COMPANY,
  WANG_CONTACT,
} from "@/test/http";

const SEARCH_COMPANY_PATH = `/api/companies?q=${encodeURIComponent("星河")}`;
const SEARCH_CONTACT_PATH = `/api/contacts?q=${encodeURIComponent("星河")}`;

function Harness({
  initial,
}: {
  initial: { link: { type: "company" | "contact"; id: string }; label: string }[];
}) {
  const [links, setLinks] = useState(initial);
  return <RecordLinkPicker links={links} onChange={setLinks} />;
}

const options = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-slot="combobox-item"]'));

describe("RecordLinkPicker", () => {
  it("输入防抖后按公司 / 联系人分组显示；选中后变为 chip；chip 可移除", async () => {
    const fetchMock = mockRoutes({
      "/api/companies": () => jsonResponse(200, COMPANIES),
      "/api/contacts": () => jsonResponse(200, CONTACTS),
      [SEARCH_COMPANY_PATH]: () => jsonResponse(200, { companies: [STAR_COMPANY] }),
      [SEARCH_CONTACT_PATH]: () => jsonResponse(200, { contacts: [WANG_CONTACT] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness initial={[]} />);
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(input).toHaveAttribute("placeholder", "添加记录");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    await waitFor(() => expect(options().length).toBeGreaterThan(0));
    const labels = Array.from(
      document.querySelectorAll('[data-slot="combobox-group"] [data-slot="combobox-label"]'),
    ).map((el) => el.textContent);
    expect(labels).toEqual(["公司", "联系人"]);

    fireEvent.change(input, { target: { value: "星河" } });
    // 防抖前不发新请求
    expect(fetchMock).not.toHaveBeenCalledWith(SEARCH_COMPANY_PATH, expect.anything());
    await waitFor(
      () => expect(fetchMock).toHaveBeenCalledWith(SEARCH_COMPANY_PATH, expect.anything()),
      {
        timeout: 1500,
      },
    );
    await waitFor(() =>
      expect(options().map((o) => o.textContent)).toEqual([
        expect.stringContaining(STAR_COMPANY.name),
        expect.stringContaining(WANG_CONTACT.name),
      ]),
    );

    fireEvent.click(options()[0]!);
    const remove = await screen.findByRole("button", {
      name: `移除关联：${STAR_COMPANY.name}`,
    });
    expect(input).toHaveValue("");
    expect(screen.getByRole("button", { name: /星河智造/ })).toBeTruthy();

    fireEvent.click(remove);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: `移除关联：${STAR_COMPANY.name}` })).toBeNull(),
    );
  });

  it("没有匹配显示「没有匹配的记录」", async () => {
    const fetchMock = mockRoutes({
      "/api/companies": () => jsonResponse(200, { companies: [] }),
      "/api/contacts": () => jsonResponse(200, { contacts: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness initial={[]} />);
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(await screen.findByText("没有匹配的记录")).toBeInTheDocument();
  });
});
