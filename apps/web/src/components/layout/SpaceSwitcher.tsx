import { Fragment, useCallback, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Check, ChevronsUpDown, Settings } from "lucide-react";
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
import { useSpaceSession } from "@/features/auth/useSession";
import { markRenameHintSeen } from "@/features/organizations/api";
import { initialOf } from "@/lib/initial";
import { useOrganization } from "@/features/organizations/useOrganization";
import { RenameTip } from "./RenameTip";

export const ORGANIZATION_SETTINGS_PATH = "/settings/organization";

/**
 * 侧栏顶部的空间切换器：触发器两行（组织名小字 + 空间名）+ ChevronsUpDown。
 * 菜单按组织分组（AGI-3 Q5=A）：每个组织一行小标题 + 它的空间（当前项带勾）→ 分隔线 →「组织设置」，
 * 后者只在当前组织里是管理员时出现；没有「新建空间」（Q17=A）。
 * 空间项走 /spaces/:spaceId 这条切换路径（与直达网址共用）。
 * 首次进入首页且未看过提示时，在触发器右侧打开一次性提示——只对组织管理员。
 */
export function SpaceSwitcher() {
  const me = useSpaceSession();
  const { state, organizations } = useOrganization();
  const { isMobile } = useSidebar();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = state.status === "ready" && state.data.role === "admin";

  // 当前空间以会话为准：分组来自组织列表（列表没回来或失败时已退回会话里的当前组织）
  const currentSpaceId = me?.space.id ?? "";
  const organizationName = me?.organization.name ?? "";
  const spaceName = me?.space.name ?? "";

  // 一次性提示：还没关过、桌面、在首页、组织管理员、且服务端说没看过时打开；任何方式关闭都记为已看过
  const [tipOpen, setTipOpen] = useState(true);
  const markedSeen = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const tipVisible =
    tipOpen && isAdmin && !isMobile && pathname === "/" && me?.tips.renameHintSeen === false;
  const dismissTip = useCallback(() => {
    setTipOpen(false);
    // 记到服务端（Q1=A）；失败不重试也不卡人，下次登录会再出现（AD8）
    if (!markedSeen.current && me?.tips.renameHintSeen === false) {
      markedSeen.current = true;
      void markRenameHintSeen().catch(() => undefined);
    }
  }, [me]);

  if (!me) return null;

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
            className="w-64"
          >
            {organizations.map((group) => (
              <Fragment key={group.id}>
                <DropdownMenuLabel
                  data-testid="switcher-org-label"
                  className="pt-2 pb-1 text-xs font-normal text-muted-foreground"
                >
                  {group.name}
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup value={currentSpaceId}>
                  {group.spaces.map((space) => (
                    <DropdownMenuRadioItem
                      key={space.id}
                      value={space.id}
                      // 自带的圆点指示器藏掉，勾画在右侧（design-system「应用壳与导航」）
                      className="gap-2 pr-8 pl-2 [&>span:first-child]:hidden"
                      onSelect={() => {
                        // 当前空间：只关菜单；其他空间走切换路径
                        if (space.id !== currentSpaceId) navigate(`/spaces/${space.id}`);
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border text-xs"
                      >
                        {initialOf(space.name)}
                      </span>
                      <span className="flex-1 truncate">{space.name}</span>
                      {space.id === currentSpaceId && (
                        <Check
                          className="absolute right-2 size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </Fragment>
            ))}
            {isAdmin && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => navigate(ORGANIZATION_SETTINGS_PATH)}>
                  <Settings aria-hidden="true" />
                  组织设置
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
