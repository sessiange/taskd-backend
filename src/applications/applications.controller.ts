// Routes des candidatures
import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { ApplicationsService } from './applications.service.js';
import { AcceptDto, ApplyDto, ListApplicationsDto, RefuseDto } from './dto/application.dto.js';

@Controller() // Chemins complets ci-dessous
@UseGuards(AuthGuard, RolesGuard)
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  // ----- Collaborateur -----

  // POST /tasks/:taskId/applications : postuler
  @Post('tasks/:taskId/applications')
  @Roles('COLLABORATOR')
  apply(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number, @Body() dto: ApplyDto) {
    return this.applications.apply(user.userId, taskId, dto);
  }

  // GET /applications/me?status=&page= : mes candidatures
  @Get('applications/me')
  @Roles('COLLABORATOR')
  listMine(@CurrentUser() user: AuthUser, @Query() query: ListApplicationsDto) {
    return this.applications.listMine(user.userId, query);
  }

  // POST /applications/:taskId/withdraw : retirer ma candidature
  @Post('applications/:taskId/withdraw')
  @Roles('COLLABORATOR')
  withdraw(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number) {
    return this.applications.withdraw(user.userId, taskId);
  }

  // POST /applications/:taskId/confirm : confirmer ma sélection
  @Post('applications/:taskId/confirm')
  @Roles('COLLABORATOR')
  confirm(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number) {
    return this.applications.confirm(user.userId, taskId);
  }

  // POST /applications/:taskId/decline : décliner ma sélection
  @Post('applications/:taskId/decline')
  @Roles('COLLABORATOR')
  decline(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number) {
    return this.applications.decline(user.userId, taskId);
  }

  // ----- Délégueur -----

  // GET /tasks/:taskId/applications?status=&page= : candidats de ma tâche
  @Get('tasks/:taskId/applications')
  @Roles('DELEGATOR')
  listForTask(
    @CurrentUser() user: AuthUser,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Query() query: ListApplicationsDto,
  ) {
    return this.applications.listForTask(user.userId, taskId, query);
  }

  // POST /tasks/:taskId/applications/:collaboratorId/accept : sélectionner un candidat
  @Post('tasks/:taskId/applications/:collaboratorId/accept')
  @Roles('DELEGATOR')
  accept(
    @CurrentUser() user: AuthUser,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Param('collaboratorId', ParseIntPipe) collaboratorId: number,
    @Body() dto: AcceptDto,
  ) {
    return this.applications.accept(user.userId, taskId, collaboratorId, dto);
  }

  // POST /tasks/:taskId/applications/:collaboratorId/refuse : refuser un candidat
  @Post('tasks/:taskId/applications/:collaboratorId/refuse')
  @Roles('DELEGATOR')
  refuse(
    @CurrentUser() user: AuthUser,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Param('collaboratorId', ParseIntPipe) collaboratorId: number,
    @Body() dto: RefuseDto,
  ) {
    return this.applications.refuse(user.userId, taskId, collaboratorId, dto);
  }
}
