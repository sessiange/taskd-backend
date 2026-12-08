// Routes du suivi des tâches
import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { TrackingService } from './tracking.service.js';
import { DisputeDto, ListTrackingDto, ProgressDto, ResolveDisputeDto } from './dto/tracking.dto.js';

@Controller() // Chemins complets ci-dessous
@UseGuards(AuthGuard, RolesGuard)
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  // GET /tracking/mine?status=&page= : mes tâches suivies (les deux rôles)
  @Get('tracking/mine')
  mine(@CurrentUser() user: AuthUser, @Query() query: ListTrackingDto) {
    return this.tracking.mine(user.userId, query);
  }

  // POST /tasks/:id/start : le collaborateur démarre
  @Post('tasks/:id/start')
  @Roles('COLLABORATOR')
  start(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.start(user.userId, id);
  }

  // PATCH /tasks/:id/progress : avancement en %
  @Patch('tasks/:id/progress')
  @Roles('COLLABORATOR')
  progress(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ProgressDto) {
    return this.tracking.setProgress(user.userId, id, dto.progress);
  }

  // POST /tasks/:id/deliver : le collaborateur livre
  @Post('tasks/:id/deliver')
  @Roles('COLLABORATOR')
  deliver(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.deliver(user.userId, id);
  }

  // POST /tasks/:id/validate : le délégueur valide
  @Post('tasks/:id/validate')
  @Roles('DELEGATOR')
  validate(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.validate(user.userId, id);
  }

  // POST /tasks/:id/close : le délégueur clôture
  @Post('tasks/:id/close')
  @Roles('DELEGATOR')
  close(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.close(user.userId, id);
  }

  // POST /tasks/:id/resolve : l'admin tranche un litige (FAVOR_COLLABORATOR, FAVOR_DELEGATOR ou RESUME)
  @Post('tasks/:id/resolve')
  @Roles('ADMIN')
  resolve(@Param('id', ParseIntPipe) id: number, @Body() dto: ResolveDisputeDto) {
    return this.tracking.resolve(id, dto);
  }

  // POST /tasks/:id/dispute : l'une ou l'autre partie ouvre un litige
  @Post('tasks/:id/dispute')
  dispute(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: DisputeDto) {
    return this.tracking.dispute(user.userId, id, dto);
  }
}
