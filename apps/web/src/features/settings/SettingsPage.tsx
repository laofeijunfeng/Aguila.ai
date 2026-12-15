import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toastSuccess } from "@/lib/toast";
import { useSession } from "@/features/auth/useSession";

/** 设置 · 账户：显示登录邮箱与「退出登录」。退出不做二次确认（可恢复：再登录即可），直接 Toast 确认。 */
export function SettingsPage() {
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
    <section aria-labelledby="settings-title" className="mx-auto w-full max-w-[400px]">
      <h1 id="settings-title" className="mb-5 text-2xl font-semibold">
        设置
      </h1>
      <Card>
        <CardHeader>
          <CardTitle>账户</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4 border-b pb-4">
            <div className="min-w-0">
              <div className="text-sm font-medium">登录邮箱</div>
              <div className="text-caption truncate text-muted-foreground">{email}</div>
            </div>
            <Button variant="outline" onClick={() => void onLogout()} disabled={loggingOut}>
              {loggingOut ? "正在退出…" : "退出登录"}
            </Button>
          </div>
          <p className="text-[13px] text-muted-foreground">
            退出后需重新用邮箱验证码登录；空间里的数据不受影响。
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
