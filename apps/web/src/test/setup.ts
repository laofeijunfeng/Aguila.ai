import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { toast } from "sonner";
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

// sonner 的 Toast 队列是模块级的，不自动消失的 Toast 会跨用例留下来：每个用例结束后清空
afterEach(() => {
  cleanup();
  toast.dismiss();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
  localStorage.clear();
  document.title = "Aguila";
});
