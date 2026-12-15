import { MembersCard } from "./MembersCard";
import { OrgNameCard } from "./OrgNameCard";
import { SpacesCard } from "./SpacesCard";

/** 设置 › 组织设置：组织名称 / 成员 / 空间三张卡堆叠（gap 16px）；加载失败与重试由各卡自己显示。 */
export function OrganizationSettings() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <OrgNameCard />
      <MembersCard />
      <SpacesCard />
    </div>
  );
}
