import { Link } from "react-router";
import { Check } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import { flashClass, useFlash } from "@/hooks/useFlash";
import { cn } from "cn";
import { formatFullTime, formatRelativeTime } from "./lib/time";
import { NameAvatar } from "./NameAvatar";
import { OwnerCell } from "./OwnerCell";
import type { Company } from "./schema";

interface CompanyRowProps {
  company: Company;
  /** 非零表示要高亮，每次高亮换新值。 */
  flashToken: number;
  /** 刚建好的行：名字旁短暂显示勾 +「已创建」。 */
  created: boolean;
  onOpen: (id: string) => void;
}

/**
 * 客户表的一行：首字方块 + 名称链接 + 域名副文本（+「已创建」）/ 负责人 / 下一个到期任务（恒「无待办」）/
 * 最近活动时间（相对时间，title 完整时间）。整行可点打开记录页，键盘走名称链接。
 */
export function CompanyRow({ company, flashToken, created, onOpen }: CompanyRowProps) {
  const phase = useFlash(flashToken);
  return (
    <TableRow
      data-testid="company-row"
      data-id={company.id}
      onClick={() => onOpen(company.id)}
      className={cn("cursor-pointer", flashClass(phase))}
    >
      <TableCell>
        <div className="flex items-center gap-2.5">
          <NameAvatar name={company.name} />
          <span className="grid leading-tight">
            <span className="flex items-center gap-2 font-medium">
              <Link to={`/customers/${company.id}`} onClick={(event) => event.stopPropagation()}>
                {company.name}
              </Link>
              {created && (
                <span className="inline-flex items-center gap-1 text-[13px] font-normal text-muted-foreground">
                  <Check className="size-3.5" aria-hidden="true" />
                  已创建
                </span>
              )}
            </span>
            {company.domain !== "" && (
              <span className="text-[13px] text-muted-foreground">{company.domain}</span>
            )}
          </span>
        </div>
      </TableCell>
      <TableCell>
        <OwnerCell owner={company.owner} />
      </TableCell>
      <TableCell>
        <span className="text-muted-foreground">无待办</span>
      </TableCell>
      <TableCell>
        <span title={formatFullTime(company.lastActivityAt)}>
          {formatRelativeTime(company.lastActivityAt)}
        </span>
      </TableCell>
    </TableRow>
  );
}
