import { Lock } from "lucide-react";
import { useDocumentTitle } from "@/lib/document-title";
import { useSpaceSession } from "@/features/auth/useSession";
import { FullPageNotice } from "./FullPageNotice";

/** 成员直达 /settings/organization：整页「需要组织管理员」（AGI-3 final-07）。 */
export function AdminRequiredPage() {
  const me = useSpaceSession();
  useDocumentTitle(`组织设置 · ${me?.space.name ?? ""} · Aguila`);
  return (
    <FullPageNotice
      testId="admin-required-page"
      icon={<Lock className="size-5.5" aria-hidden="true" />}
      title="需要组织管理员"
      description="组织设置只能由组织管理员打开。如有需要，请联系组织管理员。"
    />
  );
}
