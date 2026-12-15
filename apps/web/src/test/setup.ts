import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom 没有 elementFromPoint；input-otp 在聚焦后的定时器里会调用它
Object.defineProperty(document, "elementFromPoint", { value: () => null, configurable: true });

// 未开启 vitest globals 时 Testing Library 不会自动卸载，这里显式清理
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
  localStorage.clear();
});
