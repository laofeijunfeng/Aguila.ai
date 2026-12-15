import { Spinner } from "@/components/ui/spinner";
import { SettingsLayout } from "@/features/settings/SettingsLayout";
import { AdminRequiredPage } from "./AdminRequiredPage";
import { OrganizationSettings } from "./OrganizationSettings";
import { useOrganization } from "./useOrganization";

/**
 * /settings/organization 的路由元素：组织管理员进设置布局 + 三张卡；成员整页「需要组织管理员」。
 * 概览第一次没回来之前只给加载态、不挂卡片——成员直达时不会先发成员列表请求（403）再换被拒页；
 * 概览加载失败时按管理员路径渲染，三张卡各自给「无法加载 + 重试」，不会白屏。
 */
export function OrganizationSettingsRoute() {
  const { state } = useOrganization();
  if (state.status === "loading") {
    return (
      <p
        role="status"
        aria-live="polite"
        className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"
      >
        <Spinner className="size-4" />
        正在加载…
      </p>
    );
  }
  if (state.status === "ready" && state.data.role !== "admin") {
    return <AdminRequiredPage />;
  }
  return (
    <SettingsLayout>
      <OrganizationSettings />
    </SettingsLayout>
  );
}
