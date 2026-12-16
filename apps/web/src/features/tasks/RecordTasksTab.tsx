import type { MouseEvent, RefObject } from "react";
import { ListTodo, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ListCard, ListEmpty, ListSkeleton, LoadFailure } from "@/features/customers/ListPage";
import { TaskTable } from "./TaskTable";
import type { Task } from "./schema";
import type { TasksState } from "./useTasks";

interface RecordTasksTabProps {
  state: TasksState;
  onRetry: () => void;
  onOpenTask: (task: Task) => void;
  onTaskChanged: (next: Task | null, prevId: string) => void;
  highlightId?: string | null;
  /** 刚建好的行：行内「已创建」。 */
  createdId?: string | null;
  onCreateClick: (event: MouseEvent<HTMLButtonElement>) => void;
  createButtonRef: RefObject<HTMLButtonElement | null>;
}

const SKELETON_ROWS = 3;

/**
 * 记录页的「任务」tab（AGI-5 final-04）：「新建任务」右上 outline sm（有任务时），
 * 表格少「关联记录」列；空态里再放一个主按钮入口；加载 Skeleton；失败 LoadFailure。
 * 任务数据由页面层 useTasks({ record }) 负责。
 */
export function RecordTasksTab({
  state,
  onRetry,
  onOpenTask,
  onTaskChanged,
  highlightId = null,
  createdId = null,
  onCreateClick,
  createButtonRef,
}: RecordTasksTabProps) {
  const rows = state.status === "ready" ? state.data.tasks : [];

  return (
    <div className="flex flex-col gap-3">
      {rows.length > 0 && (
        <div className="flex justify-end">
          <Button
            ref={createButtonRef}
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            onClick={onCreateClick}
            className="max-md:h-11"
          >
            <Plus aria-hidden="true" />
            新建任务
          </Button>
        </div>
      )}
      {state.status === "error" && (
        <Card className="gap-0 py-0">
          <CardContent className="p-4">
            <LoadFailure message={state.message} onRetry={onRetry} />
          </CardContent>
        </Card>
      )}
      {state.status === "loading" && (
        <ListCard loading>
          <ListSkeleton rows={SKELETON_ROWS} columns={8} />
        </ListCard>
      )}
      {state.status === "ready" && rows.length > 0 && (
        <ListCard busy={state.busy}>
          <TaskTable
            tasks={rows}
            showLinks={false}
            onOpen={onOpenTask}
            onTaskChanged={onTaskChanged}
            highlightId={highlightId}
            createdId={createdId}
          />
        </ListCard>
      )}
      {state.status === "ready" && rows.length === 0 && (
        <Card className="gap-0 py-0">
          <CardContent className="p-0">
            <ListEmpty
              icon={<ListTodo className="size-5.5" aria-hidden="true" />}
              title="还没有任务"
              description="只需填标题，到期日和指派人可以以后再补。"
              action={
                <Button
                  ref={createButtonRef}
                  size="sm"
                  aria-haspopup="dialog"
                  onClick={onCreateClick}
                  className="max-md:h-11"
                >
                  <Plus aria-hidden="true" />
                  新建任务
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
