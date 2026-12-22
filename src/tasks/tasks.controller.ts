// Routes des tâches
import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { TasksService } from './tasks.service.js';
import { CreateTaskDto, ListTasksDto, UpdateTaskDto } from './dto/task.dto.js';

@Controller() // Pas de préfixe commun : les chemins sont complets ci-dessous
@UseGuards(AuthGuard, RolesGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  // POST /offers/:offerId/tasks : crée une tâche (brouillon) dans une offre
  @Post('offers/:offerId/tasks')
  @Roles('DELEGATOR')
  create(
    @CurrentUser() user: AuthUser,
    @Param('offerId', ParseIntPipe) offerId: number,
    @Body() dto: CreateTaskDto,
  ) {
    return this.tasks.create(user.userId, offerId, dto);
  }

  // GET /tasks?q=&skillId=&level=&minBudget=&maxBudget=&sort=&page= : tâches ouvertes (10 par page)
  @Get('tasks')
  listPublic(@Query() query: ListTasksDto) {
    return this.tasks.listPublic(query);
  }

  // GET /tasks/:id : détail
  @Get('tasks/:id')
  getDetail(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.tasks.getDetail(user.userId, id);
  }

  // PATCH /tasks/:id : modifie un brouillon
  @Patch('tasks/:id')
  @Roles('DELEGATOR')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(user.userId, id, dto);
  }

  // POST /tasks/:id/publish : publie un brouillon complet
  @Post('tasks/:id/publish')
  @Roles('DELEGATOR')
  publish(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.tasks.publish(user.userId, id);
  }

  // POST /tasks/:id/cancel : annule la tâche
  @Post('tasks/:id/cancel')
  @Roles('DELEGATOR')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.tasks.cancel(user.userId, id);
  }
}
