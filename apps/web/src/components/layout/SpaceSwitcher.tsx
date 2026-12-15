import { useCallback, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { ChevronsUpDown, Settings } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/features/auth/useSession";
import { markRenameHintSeen } from "@/features/organizations/api";
import { initialOf } from "@/lib/initial";
import type { OrganizationOverview } from "@/features/organizations/schema";
import { useOrganization } from "@/features/organizations/useOrganization";
import { RenameTip } from "./RenameTip";

export const ORGANIZATION_SETTINGS_PATH = "/settings/organization";

/**
 * 侧栏顶部的空间切换器：触发器两行（组织名小字 + 空间名）+ ChevronsUpDown；
 * 菜单：组织名标签 → 空间列表（当前项带勾）→ 分隔线 →「组织设置」；没有「新建空间」（Q17=A）。
 * 首次进入首页且未看过提示时，在触发器右侧打开一次性提示。
 */
export function SpaceSwitcher() {
  const session = useSession();
  const organization = useOrganization();
  const { isMobile } = useSidebar();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const info = session.state.status === "authenticated" ? session.state.info : null;

  // 菜单里的空间列表来自概览；加载中给 Skeleton，失败时退回会话里那一个空间，不让菜单报空
  const fallbackSpaces: OrganizationOverview["spaces"] = info
    ? [{ id: info.space.id, name: info.space.name, isDefault: true, isCurrent: true }]
    : [];
  const spaces =
    organization.state.status === "ready"
      ? organization.state.data.spaces
      : organization.state.status === "error"
        ? fallbackSpaces
        : [];
  const organizationName =
    organization.state.status === "ready"
      ? organization.state.data.organization.name
      : (info?.organization.name ?? "");
  const spaceName = info?.space.name ?? "";
  const currentSpaceId = spaces.find((space) => space.isCurrent)?.id ?? "";

  // 一次性提示：还没关过、桌面、在首页、且服务端说没看过时打开；任何方式关闭都记为已看过
  const [tipOpen, setTipOpen] = useState(true);
  const markedSeen = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const tipVisible =
    tipOpen && !isMobile && pathname === "/" && info?.tips.renameHintSeen === false;
  const dismissTip = useCallback(() => {
    setTipOpen(false);
    // 记到服务端（Q1=A）；失败不重试也不卡人，下次登录会再出现（AD8）
    if (!markedSeen.current && info?.tips.renameHintSeen === false) {
      markedSeen.current = true;
      void markRenameHintSeen().catch(() => undefined);
    }
  }, [info]);

  if (!info) return null;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu
          onOpenChange={(open) => {
            if (open && tipVisible) dismissTip();
          }}
        >
          <RenameTip
            open={tipVisible}
            onDismiss={dismissTip}
            returnFocusTo={trigger}
            onGoToSettings={() => {
              dismissTip();
              navigate(ORGANIZATION_SETTINGS_PATH);
            }}
          >
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                ref={trigger}
                size="lg"
                data-testid="space-switcher"
                data-tip-open={tipVisible || undefined}
                className="h-14 py-1.5 data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground data-[tip-open]:bg-sidebar-accent data-[tip-open]:text-sidebar-accent-foreground"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground"
                >
                  {initialOf(spaceName)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span
                    className="truncate text-xs text-muted-foreground"
                    data-testid="switcher-organization"
                  >
                    {organizationName}
                  </span>
                  <span className="truncate font-medium" data-testid="switcher-space">
                    {spaceName}
                  </span>
                </span>
                <ChevronsUpDown
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
          </RenameTip>
          <DropdownMenuContent
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
            className="w-(--radix-dropdown-menu-trigger-width) min-w-64"
          >
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              {organizationName}
            </DropdownMenuLabel>
            {organization.state.status === "loading" && (
              <div className="flex h-9 items-center gap-2 px-2" aria-hidden="true">
                <Skeleton className="size-6 rounded-md" />
                <Skeleton className="h-3.5 w-30" />
              </div>
            )}
            {organization.state.status !== "loading" && (
              <DropdownMenuRadioGroup value={currentSpaceId}>
                {spaces.map((space) => (
                  <DropdownMenuRadioItem
                    key={space.id}
                    value={space.id}
                    className="pl-2 pr-8 [&>span:first-child]:left-auto [&>span:first-child]:right-2"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border text-xs"
                    >
                      {initialOf(space.name)}
                    </span>
                    <span className="truncate">{space.name}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate(ORGANIZATION_SETTINGS_PATH)}>
              <Settings aria-hidden="true" />
              组织设置
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
