import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsArray, IsIn, IsString, Matches, ValidateIf, ValidateNested } from "class-validator";
import { publicIdPattern, publicIdPatternAny, type PublicId } from "../db/public-id.js";
import type {
  NextDueMap,
  NextDueTask,
  Task,
  TaskAssignee,
  TaskCounts,
  TaskDue,
  TaskFacets,
  TaskSource,
  TaskStatus,
  UserRef,
} from "./tasks.types.js";

/** 可选字段：没给（undefined）不校验，给了就按其余装饰器校验。 */
const ifProvided = (): PropertyDecorator => ValidateIf((_, value) => value !== undefined);
/** 可空字段：null 也跳过内部校验（null 表示清空，由 service 处理）。 */
const ifProvidedOrNull = (): PropertyDecorator =>
  ValidateIf((_, value) => value !== undefined && value !== null);

const ASSIGNEE_FILTER_PATTERN = /^(?:usr_[0-9A-Za-z]{16}|assistant|none|removed)$/;
const STATUSES = ["not_started", "in_progress", "done"] as const;
const PRIORITIES = ["high", "normal", "low"] as const;

export class TaskParamsDto {
  @ApiProperty({ description: "任务的对外 id", example: "tsk_7fK3qQ9mZx2PwR5t" })
  @Matches(new RegExp(publicIdPattern("tsk")), { message: "id 必须是任务的对外 id" })
  id!: PublicId<"tsk">;
}

export class ListTasksQueryDto {
  @ApiPropertyOptional({
    description: "按状态筛选：not_started / in_progress / done；缺省 = 全部",
    enum: STATUSES,
  })
  @ifProvided()
  @IsIn(STATUSES, { message: "status 必须是 not_started / in_progress / done" })
  status?: TaskStatus;

  @ApiPropertyOptional({
    description: "按指派人筛选：用户的对外 id（usr_…），或 assistant / none / removed；缺省 = 全部",
    example: "usr_7fK3qQ9mZx2PwR5t",
  })
  @ifProvided()
  @Matches(ASSIGNEE_FILTER_PATTERN, {
    message: "assignee 必须是用户的对外 id，或 assistant / none / removed",
  })
  assignee?: string;

  @ApiPropertyOptional({
    description: "只取直接关联这条记录的任务：公司的 cmp_ 或联系人的 ctc_ 对外 id",
    example: "cmp_7fK3qQ9mZx2PwR5t",
  })
  @ifProvided()
  @Matches(new RegExp(publicIdPatternAny("cmp", "ctc")), {
    message: "record 必须是公司或联系人的对外 id",
  })
  record?: string;
}

export class NextDueQueryDto {
  @ApiPropertyOptional({
    description: "逗号分隔的公司对外 id（每次请求合计最多 100 个）",
    example: "cmp_7fK3qQ9mZx2PwR5t,cmp_1aBcDeFgHiJkLm2n",
  })
  @ifProvided()
  @IsString({ message: "companies 必须是逗号分隔的对外 id" })
  companies?: string;

  @ApiPropertyOptional({
    description: "逗号分隔的联系人对外 id（每次请求合计最多 100 个）",
    example: "ctc_7fK3qQ9mZx2PwR5t",
  })
  @ifProvided()
  @IsString({ message: "contacts 必须是逗号分隔的对外 id" })
  contacts?: string;
}

/** 到期日：日期必填、时刻可空（只用于同日内排序与显示）。 */
export class TaskDueDto {
  @ApiProperty({ description: "到期日期 YYYY-MM-DD", example: "2026-12-17" })
  @IsString({ message: "到期日必须是字符串" })
  date!: string;

  @ApiPropertyOptional({
    description: "可选时刻 HH:mm；只用于当天排序与显示，null = 不设时刻",
    example: "09:00",
    nullable: true,
  })
  @ifProvidedOrNull()
  @IsString({ message: "到期日格式不正确" })
  time?: string | null;
}

/** 指派人：成员（userId）或助理（kind = assistant）；null = 未指派。 */
export class TaskAssigneeDto {
  @ApiProperty({ description: "指派人类型", enum: ["member", "assistant"] })
  @IsIn(["member", "assistant"], { message: "assignee.kind 必须是 member 或 assistant" })
  kind!: "member" | "assistant";

  @ApiPropertyOptional({
    description: "成员指派时的用户对外 id；kind = assistant 时不传",
    example: "usr_7fK3qQ9mZx2PwR5t",
  })
  @ValidateIf((o: TaskAssigneeDto) => o.kind === "member")
  @Matches(new RegExp(publicIdPattern("usr")), { message: "assignee.userId 必须是用户的对外 id" })
  userId?: PublicId<"usr">;
}

/** 关联记录：公司的 cmp_ 或联系人的 ctc_ 对外 id。 */
export class TaskLinkDto {
  @ApiProperty({ description: "记录类型", enum: ["company", "contact"] })
  @IsIn(["company", "contact"], { message: "links[].type 必须是 company 或 contact" })
  type!: "company" | "contact";

  @ApiProperty({ description: "记录的对外 id", example: "cmp_7fK3qQ9mZx2PwR5t" })
  @Matches(new RegExp(publicIdPatternAny("cmp", "ctc")), {
    message: "links[].id 必须是公司或联系人的对外 id",
  })
  id!: PublicId<"cmp"> | PublicId<"ctc">;
}

/** 新建 / 修改任务正文里的可写字段（标题与状态由子类声明）。 */
class TaskWritableDto {
  @ApiPropertyOptional({
    description: "到期日（可空）；给了就必须是真实日历日，时刻可空；过去日期允许",
    type: TaskDueDto,
    nullable: true,
  })
  @ifProvidedOrNull()
  @ValidateNested()
  @Type(() => TaskDueDto)
  due?: TaskDueDto | null;

  @ApiPropertyOptional({ description: "优先级，缺省 normal", enum: PRIORITIES })
  @ifProvided()
  @IsIn(PRIORITIES, { message: "priority 必须是 high / normal / low" })
  priority?: "high" | "normal" | "low";

  @ApiPropertyOptional({
    description: "指派人：创建时缺省为当前用户，null = 未指派；成员必须是本组织正式成员",
    type: TaskAssigneeDto,
    nullable: true,
  })
  @ifProvidedOrNull()
  @ValidateNested()
  @Type(() => TaskAssigneeDto)
  assignee?: TaskAssigneeDto | null;

  @ApiPropertyOptional({ description: "备注（不 trim；最多 2000 字符）" })
  @ifProvided()
  @IsString({ message: "备注必须是字符串" })
  notes?: string;
}

export class CreateTaskDto extends TaskWritableDto {
  @ApiProperty({
    description: "任务标题（服务端去首尾空白；1–200 字符）",
    example: "发送试用账号",
  })
  @IsString({ message: "标题必须是字符串" })
  title!: string;

  @ApiPropertyOptional({
    description: "关联记录（0 到多条，同一条只关联一次）：公司或联系人，必须在本空间存在",
    type: [TaskLinkDto],
  })
  @ifProvided()
  @IsArray({ message: "links 必须是数组" })
  @ValidateNested({ each: true })
  @Type(() => TaskLinkDto)
  links?: TaskLinkDto[];
}

export class UpdateTaskLinksDto {
  @ApiPropertyOptional({ description: "要新增的关联", type: [TaskLinkDto] })
  @ifProvided()
  @IsArray({ message: "links.add 必须是数组" })
  @ValidateNested({ each: true })
  @Type(() => TaskLinkDto)
  add?: TaskLinkDto[];

  @ApiPropertyOptional({
    description: "要移除的关联；不存在或已被删的记录忽略",
    type: [TaskLinkDto],
  })
  @ifProvided()
  @IsArray({ message: "links.remove 必须是数组" })
  @ValidateNested({ each: true })
  @Type(() => TaskLinkDto)
  remove?: TaskLinkDto[];
}

export class UpdateTaskDto extends TaskWritableDto {
  @ApiPropertyOptional({ description: "新标题（去首尾空白；1–200 字符）", example: "发送试用账号" })
  @ifProvided()
  @IsString({ message: "标题必须是字符串" })
  title?: string;

  @ApiPropertyOptional({
    description: "新状态；改到 done 写完成人 / 完成时间，改到其他状态清空这三项",
    enum: STATUSES,
  })
  @ifProvided()
  @IsIn(STATUSES, { message: "status 必须是 not_started / in_progress / done" })
  status?: TaskStatus;

  @ApiPropertyOptional({
    description: "增量修改关联：add / remove；都没给 = 不动",
    type: UpdateTaskLinksDto,
  })
  @ifProvided()
  @ValidateNested()
  @Type(() => UpdateTaskLinksDto)
  links?: UpdateTaskLinksDto;
}

// ── 响应形状（Swagger 文档用；运行时直接返回 service 的结果） ──

class UserRefDto {
  @ApiProperty({ description: "用户的对外 id", example: "usr_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "登录邮箱" })
  email!: string;

  @ApiProperty({ description: "已被移出当前组织（读时按成员关系判断）" })
  removed!: boolean;
}

class TaskDueViewDto {
  @ApiProperty({ description: "到期日期 YYYY-MM-DD", example: "2026-12-17" })
  date!: string;

  @ApiProperty({ description: "可选时刻 HH:mm；null = 不设时刻", nullable: true })
  time!: string | null;
}

class TaskAssigneeViewDto {
  @ApiProperty({ description: "指派人类型", enum: ["member", "assistant"] })
  kind!: "member" | "assistant";

  @ApiPropertyOptional({ description: "kind = member 时的用户引用", type: UserRefDto })
  user?: UserRef;
}

class TaskLinkViewDto {
  @ApiProperty({ description: "记录类型", enum: ["company", "contact"] })
  type!: "company" | "contact";

  @ApiProperty({ description: "记录的对外 id" })
  id!: string;

  @ApiProperty({ description: "记录名称" })
  name!: string;
}

class TaskCompletedByDto {
  @ApiProperty({ description: "完成人；用户被删时为 null", type: UserRefDto, nullable: true })
  user!: UserRef | null;

  @ApiProperty({ description: "完成来源", enum: ["user", "assistant", "workflow"] })
  source!: "user" | "assistant" | "workflow";
}

export class TaskDto {
  @ApiProperty({ description: "任务的对外 id", example: "tsk_7fK3qQ9mZx2PwR5t" })
  id!: string;

  @ApiProperty({ description: "标题" })
  title!: string;

  @ApiProperty({ description: "状态", enum: STATUSES })
  status!: TaskStatus;

  @ApiProperty({ description: "到期日；null = 未设", type: TaskDueViewDto, nullable: true })
  due!: TaskDue | null;

  @ApiProperty({ description: "优先级", enum: PRIORITIES })
  priority!: Task["priority"];

  @ApiProperty({ description: "指派人；null = 未指派", type: TaskAssigneeViewDto, nullable: true })
  assignee!: TaskAssignee | null;

  @ApiProperty({
    description: "创建来源，创建后不变",
    enum: ["user", "assistant", "workflow", "import"],
  })
  source!: TaskSource;

  @ApiProperty({
    description: "关联记录（只含仍存在且同空间的记录；按写入顺序）",
    type: [TaskLinkViewDto],
  })
  links!: TaskLinkViewDto[];

  @ApiProperty({ description: "备注" })
  notes!: string;

  @ApiProperty({ description: "创建人；用户被删时为 null", type: UserRefDto, nullable: true })
  createdBy!: UserRef | null;

  @ApiProperty({ format: "date-time", description: "创建时间（ISO 8601）" })
  createdAt!: string;

  @ApiProperty({
    description: "完成人与来源；未完成时为 null",
    type: TaskCompletedByDto,
    nullable: true,
  })
  completedBy!: TaskCompletedByDto | null;

  @ApiProperty({ format: "date-time", description: "完成时间；未完成时为 null", nullable: true })
  completedAt!: string | null;

  @ApiProperty({ description: "最后修改人；用户被删时为 null", type: UserRefDto, nullable: true })
  updatedBy!: UserRef | null;

  @ApiProperty({ format: "date-time", description: "最后修改时间（ISO 8601）" })
  updatedAt!: string;
}

class TaskCountsDto {
  @ApiProperty({ description: "范围内的任务总数（不随状态 / 指派人筛选变化）" })
  all!: number;

  @ApiProperty({ description: "未开始" })
  notStarted!: number;

  @ApiProperty({ description: "进行中" })
  inProgress!: number;

  @ApiProperty({ description: "已完成" })
  done!: number;
}

class TaskFacetsDto {
  @ApiProperty({
    description: "范围内出现过的成员指派人（仍是成员），按邮箱升序",
    type: [String],
  })
  memberIds!: TaskFacets["memberIds"];

  @ApiProperty({ description: "范围内是否有指派给助理的任务" })
  assistant!: boolean;

  @ApiProperty({ description: "范围内是否有未指派的任务" })
  unassigned!: boolean;

  @ApiProperty({ description: "范围内是否有指派给已移出成员的任务" })
  removed!: boolean;
}

export class TaskListDto {
  @ApiProperty({
    type: [TaskDto],
    description: "本空间全部任务（可按状态 / 指派人 / 记录过滤），固定排序",
  })
  tasks!: Task[];

  @ApiProperty({ type: TaskCountsDto, description: "范围内的状态计数" })
  counts!: TaskCounts;

  @ApiProperty({ type: TaskFacetsDto, description: "范围内出现过的指派人" })
  facets!: TaskFacets;
}

export class TaskEnvelopeDto {
  @ApiProperty({ type: TaskDto })
  task!: Task;
}

/** 下一个到期任务的一条（响应里的 `{ task }` 形状；前端 useNextDue 会压平成 NextDueItem）。 */
export class NextDueTaskDto {
  @ApiProperty({ description: "任务的对外 id" })
  id!: string;

  @ApiProperty({ description: "标题" })
  title!: string;

  @ApiProperty({ type: TaskDueViewDto, description: "到期日（一定有值）" })
  due!: TaskDue;

  @ApiProperty({ type: TaskAssigneeViewDto, nullable: true })
  assignee!: NextDueTask["assignee"];
}

export class NextDueItemDto {
  @ApiProperty({ type: NextDueTaskDto })
  task!: NextDueTask;
}

export class NextDueListDto {
  @ApiProperty({
    description:
      "键是请求里的每个记录对外 id（一定有键）；值为最早的未完成且有到期日的任务，null = 没有待办",
    type: "object",
    additionalProperties: {
      oneOf: [{ $ref: "#/components/schemas/NextDueItemDto" }, { type: "null" }],
    },
  })
  items!: NextDueMap;
}
