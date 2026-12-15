import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "@/components/ui/empty";

interface FullPageNoticeProps {
  icon: ReactNode;
  title: string;
  description: string;
  testId: string;
}

/**
 * 应用壳内的整页说明（AGI-3 final-07 / final-11）：内容区垂直水平居中的 Empty，
 * 48px 圆形图标 + 标题 + 说明 +「返回空间首页」。
 */
export function FullPageNotice({ icon, title, description, testId }: FullPageNoticeProps) {
  const navigate = useNavigate();
  return (
    <section data-testid={testId} className="flex h-full flex-col">
      <Empty className="gap-4">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="mb-3 size-12 rounded-full">
            {icon}
          </EmptyMedia>
          <h1 className="text-lg font-semibold">{title}</h1>
          <EmptyDescription>{description}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={() => navigate("/")}>
            <ArrowLeft aria-hidden="true" />
            返回空间首页
          </Button>
        </EmptyContent>
      </Empty>
    </section>
  );
}
