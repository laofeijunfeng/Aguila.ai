import type { CSSProperties } from "react";
import { Navigate, Route, Routes } from "react-router";
import { AppShell } from "@/components/layout/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { LoginPage } from "@/features/auth/LoginPage";
import { RequireSession, SessionProvider } from "@/features/auth/SessionContext";
import { CompanyRecordPage } from "@/features/customers/CompanyRecordPage";
import { ContactRecordPage } from "@/features/customers/ContactRecordPage";
import { ContactsPage } from "@/features/customers/ContactsPage";
import { CustomersPage } from "@/features/customers/CustomersPage";
import { TasksPage } from "@/features/tasks/TasksPage";
import { HealthPage } from "@/features/health/HealthPage";
import { EnterSpace } from "@/features/organizations/EnterSpace";
import { OrganizationSettingsRoute } from "@/features/organizations/OrganizationSettingsRoute";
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
          classNames: {
            title: "!text-sm !font-medium",
            description: "!text-[13px]",
            // 完成提示的「撤销」：32px 高（AGI-5 final-06）
            actionButton: "!h-8 !rounded-md !px-3 !text-[13px]",
          },
        }}
        containerAriaLabel="通知"
        style={{ "--width": "400px" } as CSSProperties}
      />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireSession />}>
          {/* 布局路由：侧栏 + 内容区；/、/spaces/* 与 /settings* 共用同一个实例 */}
          <Route element={<AppShell />}>
            <Route path="/" element={<HealthPage />} />
            {/* 客户档案（AGI-4）：公司与联系人两层，都没有删除入口 */}
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/customers/:companyId" element={<CompanyRecordPage />} />
            <Route path="/contacts" element={<ContactsPage />} />
            {/* 任务（AGI-5）：到期（AGI-6 占位）与全部两个页签 */}
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/contacts/:contactId" element={<ContactRecordPage />} />
            {/* 切换空间：切换器菜单项与直达网址共用（/settings/* 不会被它吞掉） */}
            <Route path="/spaces/:spaceId" element={<EnterSpace />} />
            <Route path="/settings" element={<SettingsLayout />}>
              <Route index element={<AccountSettings />} />
            </Route>
            {/* 独立于 SettingsLayout：成员直达时整页「需要组织管理员」，不带设置页的骨架 */}
            <Route path="/settings/organization" element={<OrganizationSettingsRoute />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SessionProvider>
  );
}
