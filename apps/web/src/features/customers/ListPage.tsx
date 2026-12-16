import type { ReactNode } from "react";
import { CircleAlert, Search, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "cn";

interface ListPageProps {
  titleId: string;
  title: string;
  /** 页头右侧：搜索 + 至多一个主按钮。空态时不传——页头只留标题，入口放进空态里。 */
  aside?: ReactNode;
  children: ReactNode;
}

/**
 * 对象列表页共用壳（客户 / 联系人，design-system「对象列表页与记录页通用规则」）：
 * 页头 = 标题 24px + 搜索 + 主按钮；正文（表格卡 / 空态 / 无结果 / 加载 / 失败）由页面决定。
 */
export function ListPage({ titleId, title, aside, children }: ListPageProps) {
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <header className="flex min-h-12 flex-wrap items-center gap-3">
        <h1 id={titleId} className="mr-auto text-2xl font-semibold">
          {title}
        </h1>
        {aside}
      </header>
      {children}
    </section>
  );
}

interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  /** 读屏名，如「搜索客户」。 */
  label: string;
  placeholder: string;
}

/**
 * 列表搜索（240px、type=search）：左侧 Search 图标，有内容时右侧「清除搜索」（icon-sm）。
 * 浏览器自带的清除钮隐藏，避免两个叉；清除钮高度撑满输入框（44px），窄屏再加宽到 44px。
 */
export function SearchBox({ value, onChange, label, placeholder }: SearchBoxProps) {
  return (
    <div className="relative flex w-60 max-w-full items-center">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
      />
      {value !== "" && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="清除搜索"
          onClick={() => onChange("")}
          className="absolute top-0 right-0 h-11 w-8 max-md:w-11"
        >
          <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

interface ListEmptyProps {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  /** 下一步的入口：空态放主按钮，无结果放「清除搜索」。 */
  action?: ReactNode;
}

/** 卡片里的空态 / 无结果：48px 圆形图标 + 标题 + 说明 + 动作；role=status 让读屏知道列表为空。 */
export function ListEmpty({ icon, title, description, action }: ListEmptyProps) {
  return (
    <Empty role="status" className="rounded-none border-0 p-6 md:p-12">
      <EmptyHeader className="gap-3">
        <EmptyMedia variant="icon" className="mb-3 size-12 rounded-full">
          {icon}
        </EmptyMedia>
        <EmptyTitle className="font-semibold">{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

/**
 * 列表卡片：CardContent 无内边距，表格线撑到卡片边。
 * 容器常驻，行插入（新行的「已创建」）时读屏播报；请求中 aria-busy，加载占位时给读屏一句「加载中」。
 */
export function ListCard({
  children,
  busy,
  loading = false,
}: {
  children: ReactNode;
  busy?: boolean;
  loading?: boolean;
}) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-0" aria-live="polite" aria-busy={busy || undefined}>
        {loading && (
          <span className="sr-only" role="status">
            加载中
          </span>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

/** 空值占位「—」（表格与记录页属性行共用；「未填」只用于记录页头部可编辑的域名 / 备注）。 */
export function Dash() {
  return <span className="text-muted-foreground">—</span>;
}

/** 加载占位：首列 = 28px 方块（圆头像传 round）+ 两条，其余列一条。占位行对读屏隐藏，「加载中」由 ListCard 给。 */
export function ListSkeleton({
  rows,
  columns,
  round = false,
}: {
  rows: number;
  columns: number;
  round?: boolean;
}) {
  return (
    <>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <TableRow key={rowIndex} aria-hidden="true">
          {Array.from({ length: columns }, (_, columnIndex) => (
            <TableCell key={columnIndex}>
              <div className="flex items-center gap-2.5">
                {columnIndex === 0 && (
                  <Skeleton className={cn("size-7", round ? "rounded-full" : "rounded-md")} />
                )}
                <Skeleton className="h-3.5 w-24" />
                {columnIndex === 0 && <Skeleton className="h-3 w-40 max-sm:hidden" />}
              </div>
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

/** 加载失败：就近说明 +「重试」；role=alert 让读屏立刻播报。列表与记录页共用。 */
export function LoadFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertDescription className="flex flex-wrap items-center gap-2">
        <span>{message}</span>
        <Button size="sm" variant="outline" onClick={onRetry} className="max-md:h-11">
          重试
        </Button>
      </AlertDescription>
    </Alert>
  );
}
