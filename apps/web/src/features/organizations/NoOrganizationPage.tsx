import { useState } from "react";
import { useNavigate } from "react-router";
import { Info } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { createOrganization } from "./api";
import { useDocumentTitle } from "@/lib/document-title";
import { toastError } from "@/lib/toast";
import { useSession } from "@/features/auth/useSession";

/**
 * 「你已不在任何组织」整页（design-system AGI-3 final-10）：被移除后一个组织都不剩的人登录后落在这里，
 * 不进应用壳。左上角字标 + 居中 400px 卡片；「创建组织」建个人组织与默认空间并进入。
 */
export function NoOrganizationPage() {
  const session = useSession();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  useDocumentTitle("Aguila");

  async function onCreate() {
    setCreating(true);
    try {
      await createOrganization();
      // 接口已把会话绑到新组织：刷新会话后由路由进入应用壳
      await session.refresh();
      navigate("/", { replace: true });
    } catch {
      toastError("无法创建组织", "请稍后重试");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <BrandMark className="px-6 py-4" />
      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <Card className="w-full max-w-[400px] gap-0 py-0" data-testid="no-organization-page">
          <CardContent className="flex flex-col items-center px-6 pt-8 pb-6 text-center">
            <span
              aria-hidden="true"
              className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted text-foreground"
            >
              <Info className="size-5.5" />
            </span>
            <h1 className="text-lg font-semibold">你已不在任何组织</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              你可以创建一个新组织，或请其他组织的管理员添加你的邮箱。
            </p>
            <Button className="mt-5" onClick={() => void onCreate()} disabled={creating}>
              {creating && <Spinner data-icon="inline-start" aria-hidden="true" />}
              {creating ? "创建中…" : "创建组织"}
            </Button>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
