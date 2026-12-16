import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import App from "@/App";
import { mockRoutes, type Route } from "./http";

/**
 * 在 MemoryRouter 里按路径渲染整个 App（应用壳 + 页面），fetch 换成按路径分发的替身。
 * 返回 fetch 替身，用来断言请求。未登记的路径会抛错（见 mockRoutes）。
 */
export function renderAt(path: string, routes: Record<string, Route>) {
  const fetchMock = mockRoutes(routes);
  vi.stubGlobal("fetch", fetchMock);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return fetchMock;
}

/**
 * Base UI Combobox 的输入框与选项。弹层打开后组件会把外面的内容标成 aria-hidden，
 * 按角色查会被过滤掉，所以按 data-slot / placeholder 直接找 DOM。
 */
export function comboboxInput(name: string): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(
    `input[role="combobox"][placeholder="${name}"], input[role="combobox"][aria-label="${name}"]`,
  );
  if (!input) throw new Error(`找不到可搜下拉输入框：${name}`);
  return input;
}

export function comboboxOptions(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-slot="combobox-item"]'));
}
