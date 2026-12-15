import { NavLink, Outlet } from "react-router";
import { Button } from "@/components/ui/button";

const SECTION_LINK =
  "h-9 shrink justify-start px-3 text-sm font-medium md:w-full aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground";

/**
 * 设置页骨架：页标题「设置」+ 左侧分区导航（账户 / 组织设置）+ 右侧内容。
 * 窄屏（<768px）分区导航横向排在内容上方 [design-system「设置页布局」]。
 */
export function SettingsLayout() {
  return (
    <section
      aria-labelledby="settings-title"
      className="mx-auto flex w-full max-w-4xl flex-col gap-5"
    >
      <h1 id="settings-title" className="text-2xl font-semibold">
        设置
      </h1>
      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <nav aria-label="设置分区" className="flex gap-1 md:w-40 md:flex-col">
          <Button variant="ghost" asChild className={SECTION_LINK}>
            <NavLink to="/settings" end>
              账户
            </NavLink>
          </Button>
          <Button variant="ghost" asChild className={SECTION_LINK}>
            <NavLink to="/settings/organization">组织设置</NavLink>
          </Button>
        </nav>
        <div className="min-w-0 flex-1">
          <Outlet />
        </div>
      </div>
    </section>
  );
}
