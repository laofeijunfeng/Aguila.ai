import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/features/auth/useSession";
import { toastSuccess } from "@/lib/toast";
import { SettingsCard } from "./SettingsCard";

/** 设置 › 账户：登录邮箱（只读）+「退出登录」。退出不做二次确认（可恢复：再登录即可），直接 Toast 确认。 */
export function AccountSettings() {
  const session = useSession();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const email = session.state.status === "authenticated" ? session.state.info.user.email : "";

  async function onLogout() {
    setLoggingOut(true);
    try {
      await session.logout();
      toastSuccess("已退出登录");
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <SettingsCard title="账户" description="你用邮箱验证码登录 Aguila。">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-18 text-muted-foreground">登录邮箱</span>
        <span className="min-w-0 truncate" data-testid="account-email">
          {email}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={() => void onLogout()}
          disabled={loggingOut}
        >
          {loggingOut && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {loggingOut ? "正在退出…" : "退出登录"}
        </Button>
      </div>
    </SettingsCard>
  );
}
