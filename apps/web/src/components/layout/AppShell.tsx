import { NavLink, Outlet, useLocation } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { SpaceSwitcher } from "@/components/layout/SpaceSwitcher";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { OrganizationProvider } from "@/features/organizations/OrganizationProvider";
import { initialOf } from "@/lib/initial";
import { useSession } from "@/features/auth/useSession";
import { useDocumentTitle } from "@/lib/document-title";

const NAV_ITEMS = [
  { to: "/", label: "概览", end: true },
  { to: "/settings", label: "设置", end: false },
] as const;

/**
 * 受保护页面的布局路由（design-system「应用壳与导航」）：240px 侧栏 = 顶部空间切换器 + 业务导航 +
 * 底部用户行与主题切换；右侧内容区渲染子路由。整个受保护区域只有一个实例，概览只拉一次、侧栏状态跨页保留。
 * 桌面固定不折叠（AD6），<768px 收为抽屉并在顶部给 SidebarTrigger。
 */
export function AppShell() {
  const session = useSession();
  const { pathname } = useLocation();
  const info = session.state.status === "authenticated" ? session.state.info : null;
  const spaceName = info?.space.name ?? "";
  // 浏览器标题：空间页「{空间名} · Aguila」，设置页「设置 · {空间名} · Aguila」
  useDocumentTitle(
    pathname.startsWith("/settings") ? `设置 · ${spaceName} · Aguila` : `${spaceName} · Aguila`,
  );

  return (
    <OrganizationProvider>
      <SidebarProvider>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:text-foreground"
        >
          跳到主要内容
        </a>
        <Sidebar collapsible="none" aria-label="侧边栏" className="border-r border-sidebar-border">
          <SidebarHeader>
            <SpaceSwitcher />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel className="sr-only">主导航</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {NAV_ITEMS.map((item) => (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton
                        asChild
                        isActive={item.end ? pathname === item.to : pathname.startsWith(item.to)}
                        className="h-11 px-3 font-medium"
                      >
                        <NavLink to={item.to} end={item.end}>
                          {item.label}
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter className="flex-row items-center gap-1">
            <SidebarMenu className="min-w-0 flex-1">
              <SidebarMenuItem>
                <SidebarMenuButton asChild className="h-12" data-testid="sidebar-user">
                  <NavLink
                    to="/settings"
                    aria-label={info ? `${info.user.email}，账户设置` : "账户设置"}
                  >
                    <Avatar className="size-7">
                      <AvatarFallback className="text-xs font-medium">
                        {initialOf(info?.user.email ?? "?")}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate font-medium" data-testid="sidebar-email">
                      {info?.user.email}
                    </span>
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
            <ThemeToggle />
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-12 items-center gap-2 border-b border-border px-3 md:hidden">
            <SidebarTrigger className="size-11" />
            <span className="truncate text-sm font-medium">{spaceName}</span>
          </header>
          <main id="main-content" tabIndex={-1} className="flex-1 p-4 md:p-6">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </OrganizationProvider>
  );
}
