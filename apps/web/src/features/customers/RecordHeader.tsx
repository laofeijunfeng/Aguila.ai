import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";

interface RecordHeaderProps {
  /** 上级：如「客户」、联系人所属的公司；末项（当前记录）单独传 current。 */
  parents: { label: string; to: string }[];
  current: string;
  /** 标题行：名字（或行内编辑态）+ 铅笔；联系人前面多一个头像。 */
  title: ReactNode;
  /** 属性行，每项 = { label, value }；可改的值旁放铅笔图标按钮。 */
  attributes: { label: string; value: ReactNode }[];
  children?: ReactNode;
}

/**
 * 记录页头部（公司 / 联系人共用，design-system「对象列表页与记录页通用规则」）：
 * 面包屑 13px（末项 aria-current）→ 标题行 24px/600 → 属性行 dl（标签 12px muted、值 14px，窄屏换行）。
 * 标题下预留动作行（AGI-5 接「新建任务」），这里不渲染空行。
 */
export function RecordHeader({ parents, current, title, attributes, children }: RecordHeaderProps) {
  return (
    <>
      <Breadcrumb aria-label="面包屑">
        <BreadcrumbList className="text-[13px]">
          {parents.map((crumb) => (
            <Fragment key={crumb.to}>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link to={crumb.to}>{crumb.label}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              {/* 分隔符是与项同级的 <li>，不能放进 <li> 里 */}
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem>
            <BreadcrumbPage aria-current="page">{current}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="mt-2 flex min-h-8 items-center gap-3">{title}</div>
      <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-4">
        {attributes.map(({ label, value }) => (
          <div key={label} className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="flex min-h-7 items-center gap-1.5 text-sm">{value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </>
  );
}

/** 记录页头部加载占位（plan B6）：上级面包屑可点 + 标题条 + 属性行（标签条 + 值条）。 */
export function RecordHeaderSkeleton({
  parents,
  attributes,
}: {
  parents: { label: string; to: string }[];
  attributes: number;
}) {
  return (
    <div role="status" aria-busy="true" aria-label="加载中">
      <Breadcrumb aria-label="面包屑">
        <BreadcrumbList className="text-[13px]">
          {parents.map((crumb) => (
            <Fragment key={crumb.to}>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link to={crumb.to}>{crumb.label}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem>
            <BreadcrumbPage aria-current="page">
              <Skeleton className="h-3.5 w-20" />
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="mt-2 flex min-h-8 items-center" aria-hidden="true">
        <Skeleton className="h-7 w-40" />
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-4" aria-hidden="true">
        {Array.from({ length: attributes }, (_, index) => (
          <div key={index} className="grid gap-1">
            <dt>
              <Skeleton className="h-3 w-12" />
            </dt>
            <dd>
              <Skeleton className="h-5 w-28" />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
