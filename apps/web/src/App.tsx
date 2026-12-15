import type { CSSProperties } from "react";
import { Navigate, Route, Routes } from "react-router";
import { AppShell } from "@/components/layout/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireSession, SessionProvider } from "@/features/auth/SessionContext";
import { HealthPage } from "@/features/health/HealthPage";
import { SettingsPage } from "@/features/settings/SettingsPage";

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
          <Route
            path="/"
            element={
              <AppShell>
                <HealthPage />
              </AppShell>
            }
          />
          <Route
            path="/settings"
            element={
              <AppShell>
                <SettingsPage />
              </AppShell>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SessionProvider>
  );
}
