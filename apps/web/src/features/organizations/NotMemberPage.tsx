import { Info } from "lucide-react";
import { useDocumentTitle } from "@/lib/document-title";
import { useSpaceSession } from "@/features/auth/useSession";
import { FullPageNotice } from "./FullPageNotice";

interface NotMemberPageProps {
  /** 那个进不去的组织名（接口 NOT_A_MEMBER 的 details.organizationName）。 */
  organizationName: string;
}

/** 直接打开已不在的组织的空间网址：整页「你已不在「X」」（AGI-3 final-11）。 */
export function NotMemberPage({ organizationName }: NotMemberPageProps) {
  const me = useSpaceSession();
  useDocumentTitle(`${organizationName} · ${me?.space.name ?? ""} · Aguila`);
  return (
    <FullPageNotice
      testId="not-member-page"
      icon={<Info className="size-5.5" aria-hidden="true" />}
      title={`你已不在「${organizationName}」`}
      description="你已被移出该组织。如需重新加入，请联系该组织的管理员。"
    />
  );
}
