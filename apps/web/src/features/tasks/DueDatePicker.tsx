import { useId, useRef } from "react";
import { zhCN } from "date-fns/locale";
import { CalendarDays, Info, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "cn";
import {
  formatDateString,
  formatDueButton,
  parseDateString,
  quickDate,
  todayString,
  type QuickDateKind,
} from "./lib/due";
import type { TaskDue } from "./schema";

const QUICK_KINDS: QuickDateKind[] = ["today", "tomorrow", "next_week"];
const QUICK_LABELS: Record<QuickDateKind, string> = {
  today: "今天",
  tomorrow: "明天",
  next_week: "下周",
};

interface DueDatePickerProps {
  id?: string;
  value: TaskDue | null;
  onChange: (next: TaskDue | null) => void;
  disabled?: boolean;
}

/**
 * 到期日选择（AGI-5 final-03）：按钮 → Popover 左侧快捷项（今天 / 明天 / 下周 / 自定义日期）、
 * 右侧日历常显、底部「时刻」与「清除」；有值时按钮旁给清除叉。
 * 选日期保留已有时刻，选时刻保留已有日期（没有日期时取今天）。
 * 选了过去日期不是错误：字段下方给非阻断提示（由调用方渲染，见 DueDateWarning）。
 */
export function DueDatePicker({ id, value, onChange, disabled = false }: DueDatePickerProps) {
  const timeId = useId();
  const calendarRef = useRef<HTMLDivElement | null>(null);
  const today = todayString();
  const now = parseDateString(today) ?? new Date();
  const selected = value === null ? undefined : parseDateString(value.date);

  return (
    <div className="flex items-center gap-1">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            className={cn(
              "justify-start gap-2 font-normal",
              value === null && "text-muted-foreground",
            )}
          >
            <CalendarDays className="text-muted-foreground" aria-hidden="true" />
            {formatDueButton(value)}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-2">
          <div className="flex gap-2">
            <div className="grid content-start gap-0.5">
              <span className="px-2.5 py-1 text-xs text-muted-foreground">快捷</span>
              {QUICK_KINDS.map((kind) => (
                <Button
                  key={kind}
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-pressed={value !== null && value.date === quickDate(kind, now)}
                  className="justify-start aria-pressed:bg-accent aria-pressed:font-medium"
                  onClick={() =>
                    onChange({ date: quickDate(kind, now), time: value?.time ?? null })
                  }
                >
                  {QUICK_LABELS[kind]}
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => {
                  // 自定义日期不改变已选值：只把焦点交给右侧常显日历（已选的那一天，否则今天）
                  const calendar = calendarRef.current;
                  const target =
                    calendar?.querySelector<HTMLElement>("[data-selected-single='true']") ??
                    calendar?.querySelector<HTMLElement>("td[data-today='true'] button") ??
                    calendar?.querySelector<HTMLElement>("[data-day]");
                  target?.focus();
                }}
              >
                自定义日期…
              </Button>
            </div>
            <div ref={calendarRef} className="rounded-md border p-1">
              <Calendar
                mode="single"
                weekStartsOn={1}
                locale={zhCN}
                selected={selected}
                defaultMonth={selected}
                onSelect={(date) => {
                  if (date) {
                    onChange({ date: formatDateString(date), time: value?.time ?? null });
                  }
                }}
                labels={{
                  labelPrevious: () => "上一月",
                  labelNext: () => "下一月",
                }}
                formatters={{
                  formatCaption: (month) => `${month.getFullYear()}年${month.getMonth() + 1}月`,
                  formatWeekdayName: (date) => "日一二三四五六"[date.getDay()] ?? "",
                }}
                className="p-0"
              />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2 text-[13px]">
            <label htmlFor={timeId} className="text-muted-foreground">
              时刻
            </label>
            <input
              id={timeId}
              type="time"
              value={value?.time ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const time = event.target.value;
                onChange({
                  date: value?.date ?? today,
                  time: time === "" ? null : time,
                });
              }}
              className="h-9 rounded-md border border-input bg-transparent px-2 text-[13px] shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
            />
            <span className="text-xs text-muted-foreground">选填，只用于当天排序</span>
            {value !== null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto text-muted-foreground"
                onClick={() => onChange(null)}
              >
                清除
              </Button>
            )}
          </div>
        </PopoverContent>
      </Popover>
      {value !== null && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="清除到期日"
          disabled={disabled}
          className="text-muted-foreground max-md:size-11"
          onClick={() => onChange(null)}
        >
          <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

/** 选中日期早于今天时的非阻断提示（不改变主按钮状态）。 */
export function DueDateWarning({ due }: { due: TaskDue | null }) {
  if (due === null) return null;
  const date = parseDateString(due.date);
  if (!date) return null;
  const today = parseDateString(todayString());
  if (!today || date.getTime() >= today.getTime()) return null;
  return (
    <Alert>
      <Info aria-hidden="true" />
      <AlertDescription className="text-[13px]">
        <p className="font-medium text-foreground">这个日期已经过去</p>
        <p>保存后，任务会出现在到期视图的「逾期」栏。</p>
      </AlertDescription>
    </Alert>
  );
}
