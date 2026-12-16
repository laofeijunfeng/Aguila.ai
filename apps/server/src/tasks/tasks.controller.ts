import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { OrgAuthContext } from "../auth/auth.types.js";
import { CurrentUser } from "../context/current-user.decorator.js";
import { ErrorResponseDto } from "../health/health.dto.js";
import {
  CreateTaskDto,
  ListTasksQueryDto,
  NextDueListDto,
  NextDueQueryDto,
  TaskEnvelopeDto,
  TaskListDto,
  TaskParamsDto,
  UpdateTaskDto,
} from "./tasks.dto.js";
import {
  ASSIGNEE_NOT_MEMBER_MESSAGE,
  DUE_INVALID_MESSAGE,
  LINKED_RECORD_NOT_FOUND_MESSAGE,
  NEXT_DUE_BAD_ID_MESSAGE,
  NEXT_DUE_TOO_MANY_MESSAGE,
  PATCH_EMPTY_MESSAGE,
  RECORD_FILTER_REQUIRED_MESSAGE,
  TITLE_EMPTY_MESSAGE,
  TITLE_TOO_LONG_MESSAGE,
  NOTES_TOO_LONG_MESSAGE,
  TasksService,
} from "./tasks.service.js";
import type { NextDueMap, TaskEnvelope, TaskList } from "./tasks.types.js";

const NO_SESSION = { type: ErrorResponseDto, description: "没有会话" };
const NOT_FOUND = { type: ErrorResponseDto, description: "NOT_FOUND：请求的资源不存在" };
const BAD_ID = { type: ErrorResponseDto, description: "VALIDATION_ERROR：id 必须是任务的对外 id" };
const TASK_VALIDATION = `VALIDATION_ERROR：${TITLE_EMPTY_MESSAGE} / ${TITLE_TOO_LONG_MESSAGE} / ${DUE_INVALID_MESSAGE} / ${LINKED_RECORD_NOT_FOUND_MESSAGE} / ${NOTES_TOO_LONG_MESSAGE} / ${ASSIGNEE_NOT_MEMBER_MESSAGE}`;
const TASK_BAD_REQUEST = { type: ErrorResponseDto, description: TASK_VALIDATION };
const TASK_BAD_PATCH = {
  type: ErrorResponseDto,
  description: `${TASK_VALIDATION} / ${PATCH_EMPTY_MESSAGE}（至少带一项）`,
};

@ApiTags("tasks")
@Controller("tasks")
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiOperation({
    summary:
      "任务列表（AGI-5）：本空间全部任务，不分页；status / assignee 可叠加筛选，record 只取直接关联该记录的任务；固定排序；带范围内计数与指派人候选项",
  })
  @ApiOkResponse({ type: TaskListDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: `VALIDATION_ERROR：${RECORD_FILTER_REQUIRED_MESSAGE} / 查询参数格式不对`,
  })
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiUnauthorizedResponse(NO_SESSION)
  list(@CurrentUser() auth: OrgAuthContext, @Query() query: ListTasksQueryDto): Promise<TaskList> {
    return this.tasks.listTasks(auth, {
      status: query.status,
      assignee: query.assignee,
      record: query.record,
    });
  }

  @Get("next-due")
  @ApiOperation({
    summary:
      "下一个到期任务（AGI-5）：公司 = 直接关联该公司的任务 + 关联到该公司联系人的任务，联系人 = 直接关联；取未完成、有到期日、最早的一条（逾期也算，到期日相同按创建时间）",
  })
  @ApiOkResponse({ type: NextDueListDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: `VALIDATION_ERROR：${NEXT_DUE_BAD_ID_MESSAGE} / ${NEXT_DUE_TOO_MANY_MESSAGE}`,
  })
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiUnauthorizedResponse(NO_SESSION)
  nextDue(
    @CurrentUser() auth: OrgAuthContext,
    @Query() query: NextDueQueryDto,
  ): Promise<{ items: NextDueMap }> {
    return this.tasks.nextDue(auth, { companies: query.companies, contacts: query.contacts });
  }

  @Post()
  @ApiOperation({
    summary:
      "新建任务：只需标题；到期日 / 优先级 / 指派人 / 关联记录 / 备注都可后补；指派人缺省当前用户；来源恒为手工",
  })
  @ApiCreatedResponse({ type: TaskEnvelopeDto, description: "新建的任务" })
  @ApiBadRequestResponse(TASK_BAD_REQUEST)
  @ApiUnauthorizedResponse(NO_SESSION)
  create(@CurrentUser() auth: OrgAuthContext, @Body() dto: CreateTaskDto): Promise<TaskEnvelope> {
    return this.tasks.create(auth, dto);
  }

  @Get(":id")
  @ApiOperation({ summary: "任务详情（id 为对外 id，必须在本空间）" })
  @ApiOkResponse({ type: TaskEnvelopeDto })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiBadRequestResponse(BAD_ID)
  get(@CurrentUser() auth: OrgAuthContext, @Param() params: TaskParamsDto): Promise<TaskEnvelope> {
    return this.tasks.getTask(auth, params.id);
  }

  @Patch(":id")
  @ApiOperation({
    summary:
      "改任务（标题 / 状态 / 到期日 / 优先级 / 指派人 / 备注 / 关联记录，至少一项）：值没变的字段不算变化；改到已完成写完成人 / 完成时间，改到其他状态清空；已完成任务仍可改其他字段",
  })
  @ApiOkResponse({ type: TaskEnvelopeDto, description: "改后的任务；没有变化时与 GET 相同" })
  @ApiBadRequestResponse(TASK_BAD_PATCH)
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  update(
    @CurrentUser() auth: OrgAuthContext,
    @Param() params: TaskParamsDto,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskEnvelope> {
    return this.tasks.updateTask(auth, params.id, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({
    summary:
      "删除任务：同一事务删关联、删任务，并在每条仍存在的关联记录上写一条 task_deleted 事件、刷新所属公司的最近活动时间",
  })
  @ApiNoContentResponse({ description: "已删除" })
  @ApiUnauthorizedResponse(NO_SESSION)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiBadRequestResponse(BAD_ID)
  async remove(@CurrentUser() auth: OrgAuthContext, @Param() params: TaskParamsDto): Promise<void> {
    await this.tasks.remove(auth, params.id);
  }
}
