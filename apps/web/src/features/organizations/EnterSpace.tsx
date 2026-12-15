import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { Spinner } from "@/components/ui/spinner";
import { ApiError } from "@/lib/api";
import { toastError } from "@/lib/toast";
import { useSession, useSpaceSession } from "@/features/auth/useSession";
import { useOrganization } from "./useOrganization";
import { NotMemberPage } from "./NotMemberPage";
import { switchSpace } from "./api";

const notMemberDetailsSchema = z.object({ organizationName: z.string() });

/**
 * /spaces/:spaceId——切换器菜单项与直达网址共用的切换路径（Q6=A）：
 * 就是当前空间 → 回首页；否则 PUT /api/auth/me/space 换过去，刷新会话与概览后回首页。
 * 不是成员（NOT_A_MEMBER）→ 整页「你已不在「X」」；其他失败 → Toast 后回首页。
 */
export function EnterSpace() {
  const { spaceId = "" } = useParams();
  const me = useSpaceSession();
  const { refresh } = useSession();
  const { reload } = useOrganization();
  const navigate = useNavigate();
  // 记下是哪个空间的结论：同一个实例里从 /spaces/a 跳到 /spaces/b 时不串页
  const [notMember, setNotMember] = useState<{ spaceId: string; organizationName: string } | null>(
    null,
  );
  // 同一个 spaceId 只切一次：StrictMode 双跑 effect、刷新会话引起的重渲染都不能再发请求
  const startedFor = useRef<string | null>(null);
  // 卸载后不再 setState / 跳转（请求本身让它跑完）
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    // 就是当前空间：不发请求，渲染时直接回首页
    if (me && spaceId === me.space.id) return;
    if (startedFor.current === spaceId) return;
    startedFor.current = spaceId;
    void (async () => {
      try {
        await switchSpace(spaceId);
        // 切换器文字、菜单分组、浏览器标题、「组织设置」入口的角色都来自会话与概览
        await Promise.all([refresh(), reload()]);
        if (alive.current) navigate("/", { replace: true });
      } catch (error) {
        if (!alive.current) return;
        if (error instanceof ApiError && error.code === "NOT_A_MEMBER") {
          const details = notMemberDetailsSchema.safeParse(error.details);
          setNotMember({
            spaceId,
            organizationName: details.success ? details.data.organizationName : error.message,
          });
          return;
        }
        toastError("无法切换空间", "请稍后重试");
        navigate("/", { replace: true });
      }
    })();
  }, [spaceId, me, refresh, reload, navigate]);

  if (me && spaceId === me.space.id) {
    return <Navigate to="/" replace />;
  }
  const notMemberOf = notMember?.spaceId === spaceId ? notMember.organizationName : null;
  if (notMemberOf !== null) {
    return <NotMemberPage organizationName={notMemberOf} />;
  }
  return (
    <p
      role="status"
      data-testid="enter-space"
      className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"
    >
      <Spinner className="size-4" />
      正在进入空间…
    </p>
  );
}
