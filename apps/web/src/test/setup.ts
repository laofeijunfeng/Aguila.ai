import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom 没有 elementFromPoint；input-otp 在聚焦后的定时器里会调用它
Object.defineProperty(document, "elementFromPoint", { value: () => null, configurable: true });

// jsdom 没有 matchMedia：shadcn Sidebar 的 useIsMobile 用它判断 <768px；测试里按桌面处理
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  writable: true,
  value: (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList,
});

// Radix 的 DropdownMenu / Popover 在 jsdom 里会用到这几个浏览器 API，原生 jsdom 没有
HTMLElement.prototype.hasPointerCapture ??= () => false;
HTMLElement.prototype.releasePointerCapture ??= () => {};
HTMLElement.prototype.scrollIntoView ??= () => {};
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

// 未开启 vitest globals 时 Testing Library 不会自动卸载，这里显式清理
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
  localStorage.clear();
  document.title = "Aguila";
});
