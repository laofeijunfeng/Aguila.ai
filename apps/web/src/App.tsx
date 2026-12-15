import type { CSSProperties } from "react";
import { Navigate, Route, Routes } from "react-router";
import { AppShell } from "@/components/layout/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireSession, SessionProvider } from "@/features/auth/SessionContext";
import { HealthPage } from "@/features/health/HealthPage";
import { OrganizationSettings } from "@/features/organizations/OrganizationSettings";
import { AccountSettings } from "@/features/settings/AccountSettings";
import { SettingsLayout } from "@/features/settings/SettingsLayout";

export default function App() {
  return (
    <SessionProvider>
      <Toaster
        position="bottom-right"
        duration={Infinity}
        closeButton
        toastOptions={{
          closeButtonAriaLabel: "关闭提示",
          classNames: { title: "!text-sm !font-medium", description: "!text-[13px]" },
        }}
        containerAriaLabel="通知"
        style={{ "--width": "400px" } as CSSProperties}
      />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireSession />}>
          {/* 布局路由：侧栏 + 内容区；/ 与 /settings* 共用同一个实例 */}
          <Route element={<AppShell />}>
            <Route path="/" element={<HealthPage />} />
            <Route path="/settings" element={<SettingsLayout />}>
              <Route index element={<AccountSettings />} />
              <Route path="organization" element={<OrganizationSettings />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SessionProvider>
  );
}
