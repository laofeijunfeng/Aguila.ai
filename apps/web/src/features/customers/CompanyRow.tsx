import { Link } from "react-router";
import { Check } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import { flashClass, useFlash } from "@/hooks/useFlash";
import { cn } from "cn";
import { formatFullTime, formatRelativeTime } from "./lib/time";
import { NextDueCell, type NextDueItem } from "@/features/tasks";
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
  /** 该公司的「下一个到期任务」（批量取数）；null = 无待办。 */
  nextDue: NextDueItem | null;
  /** next-due 是否已返回（未返回时这一格留空）。 */
  nextDueReady?: boolean;
  /** 点列表列里「下一个到期任务」：定位到该公司的任务 tab 并高亮（Q1–Q7=A）。 */
  onLocateTask: (companyId: string, taskId: string) => void;
}

/**
 * 客户表的一行：首字方块 + 名称链接 + 域名副文本（+「已创建」）/ 负责人 / 下一个到期任务（标题 + 到期；无待办为「—」）/
 * 最近活动时间（相对时间，title 完整时间）。整行可点打开记录页，键盘走名称链接。
 */
export function CompanyRow({
  company,
  flashToken,
  created,
  onOpen,
  nextDue,
  nextDueReady = true,
  onLocateTask,
}: CompanyRowProps) {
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
        <NextDueCell
          item={nextDue}
          ready={nextDueReady}
          onLocate={() => {
            if (nextDue !== null) onLocateTask(company.id, nextDue.id);
          }}
        />
      </TableCell>
      <TableCell>
        <span title={formatFullTime(company.lastActivityAt)}>
          {formatRelativeTime(company.lastActivityAt)}
        </span>
      </TableCell>
    </TableRow>
  );
}
