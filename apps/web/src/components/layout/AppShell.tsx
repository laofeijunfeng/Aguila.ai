import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { BrandMark } from "@/components/layout/BrandMark";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { useSession } from "@/features/auth/useSession";
import { APP_VERSION } from "@/lib/version";

const NAV_ITEMS = [
  { to: "/", label: "概览", end: true },
  { to: "/settings", label: "设置", end: false },
] as const;

const NAV_LINK_CLASS =
  "flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-sidebar-accent";

/** 基础布局壳：侧栏（品牌 / 导航 / 主题切换 / 登录邮箱）+ 内容区；窄屏下侧栏收为顶部条。 */
export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const email = session.state.status === "authenticated" ? session.state.info.user.email : "";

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
        <BrandMark className="px-4 py-3" />
        <nav aria-label="主导航" className="md:px-2">
          <ul className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className={NAV_LINK_CLASS}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2 px-3 py-2 md:mt-auto md:flex-col md:items-stretch md:gap-3">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <span className="hidden text-caption text-muted-foreground md:inline">
              Aguila {APP_VERSION}
            </span>
          </div>
          {email && (
            <span
              className="hidden truncate text-caption text-muted-foreground md:inline"
              title={email}
            >
              {email}
            </span>
          )}
        </div>
      </aside>
      <main id="main-content" className="flex-1 p-4 md:p-6" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
