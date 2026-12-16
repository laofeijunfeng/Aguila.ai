import { FileQuestion } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from "@/components/ui/empty";

interface RecordNotFoundProps {
  /** 整页标题（h1），如「找不到这家公司」。 */
  title: string;
  description?: string;
  backTo: string;
  backLabel: string;
}

/** 记录不存在或不在本空间（接口 404、网址里的 id 格式不对）：整页说明 + 返回列表。 */
export function RecordNotFound({ title, description, backTo, backLabel }: RecordNotFoundProps) {
  const navigate = useNavigate();
  return (
    <section className="flex h-full flex-col">
      <Empty className="gap-4">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="mb-3 size-12 rounded-full">
            <FileQuestion className="size-5.5" aria-hidden="true" />
          </EmptyMedia>
          <h1 className="text-lg font-semibold">{title}</h1>
          {description && <EmptyDescription>{description}</EmptyDescription>}
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={() => navigate(backTo)}>
            {backLabel}
          </Button>
        </EmptyContent>
      </Empty>
    </section>
  );
}
