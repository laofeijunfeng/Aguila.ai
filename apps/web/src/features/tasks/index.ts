// 任务模块（AGI-5）统一出口：页面、记录页 tab、班组 / 列表集成都从这里取。

export * from "./schema";
export {
  fetchTasks,
  fetchTask,
  createTask,
  updateTask,
  deleteTask,
  fetchNextDue,
  type TaskFilter,
} from "./api";

export {
  todayString,
  formatDueShort,
  formatDueCell,
  formatDueButton,
  isOverdue,
  quickDate,
  parseDateString,
  formatDateString,
  type QuickDateKind,
} from "./lib/due";
export { compareTasks, sortTasks } from "./lib/sort";
export { applyTask, removeTask, computeCounts, computeFacets } from "./lib/list";

export { useTasks, type TasksState } from "./useTasks";
export { useTask, type TaskState } from "./useTask";
export { useNextDue, type NextDueMap } from "./useNextDue";

export {
  AssigneeCell,
  DueCell,
  PriorityCell,
  StatusBadge,
  SourceCell,
  LinkChip,
  LinkChips,
} from "./TaskCells";
export { DeleteTaskDialog } from "./DeleteTaskDialog";
export { DueDatePicker, DueDateWarning } from "./DueDatePicker";
export { AssigneeSelect } from "./AssigneeSelect";
export { RecordLinkPicker } from "./RecordLinkPicker";
export { TaskTable } from "./TaskTable";
export { CreateTaskDialog } from "./CreateTaskDialog";
export { TaskDetailSheet } from "./TaskDetailSheet";
export { TasksPage } from "./TasksPage";
export { RecordTasksTab } from "./RecordTasksTab";
export { NextDueTask } from "./NextDueTask";
export { NextDueCell } from "./NextDueCell";
