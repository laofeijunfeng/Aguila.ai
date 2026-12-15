import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface SettingsCardProps {
  title: string;
  description: string;
  children: ReactNode;
  /** 表格卡：正文去内边距，只留 4/8/8，让表格线撑到卡片边（design-system「设置页布局」）。 */
  tight?: boolean;
  busy?: boolean;
}

/** 设置页卡片：标题 14/600 + 说明 13px muted；正文内边距 16/24/20，卡片本身不留白。 */
export function SettingsCard({
  title,
  description,
  children,
  tight = false,
  busy = false,
}: SettingsCardProps) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="pt-4">
        <CardTitle className="text-sm">{title}</CardTitle>
        <CardDescription className="text-[13px]">{description}</CardDescription>
      </CardHeader>
      <CardContent
        className={tight ? "px-2 pt-1 pb-2" : "px-6 pt-4 pb-5"}
        aria-busy={busy || undefined}
      >
        {children}
      </CardContent>
    </Card>
  );
}
