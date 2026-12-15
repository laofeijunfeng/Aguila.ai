import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { APP_VERSION } from "@/lib/version";

const NAV_ITEMS = [{ href: "/", label: "概览", current: true }] as const;

/** 基础布局壳：侧栏（品牌 / 导航 / 主题切换）+ 内容区；窄屏下侧栏收为顶部条。 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:text-foreground"
      >
        跳到主要内容
      </a>
      <aside
        aria-label="侧边栏"
        className="flex w-full items-center justify-between border-b border-sidebar-border bg-sidebar text-sidebar-foreground md:h-screen md:w-60 md:flex-col md:items-stretch md:justify-between md:border-r md:border-b-0"
      >
        <div className="flex items-center gap-2 px-4 py-3">
          <span
            aria-hidden="true"
            className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
          >
            A
          </span>
          <span className="text-[15px] font-semibold">Aguila</span>
        </div>
        <nav aria-label="主导航" className="md:px-2">
          <ul className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  aria-current={item.current ? "page" : undefined}
                  className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-sidebar-accent"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2 px-3 py-2 md:mt-auto">
          <ThemeToggle />
          <span className="hidden text-caption text-muted-foreground md:inline">
            Aguila {APP_VERSION}
          </span>
        </div>
      </aside>
      <main id="main-content" className="flex-1 p-4 md:p-6" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
