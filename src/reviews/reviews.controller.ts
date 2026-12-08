// Routes des avis et du profil public
import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { PaginationDto } from '../common/pagination.js';
import { ReviewsService } from './reviews.service.js';
import { CreateReviewDto } from './dto/review.dto.js';

@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  // POST /tasks/:taskId/reviews : laisser un avis
  @Post('tasks/:taskId/reviews')
  create(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number, @Body() dto: CreateReviewDto) {
    return this.reviews.create(user.userId, taskId, dto);
  }

  // GET /users/:id/reviews?page= : avis reçus par un utilisateur
  @Get('users/:id/reviews')
  listForUser(@Param('id', ParseIntPipe) id: number, @Query() query: PaginationDto) {
    return this.reviews.listForUser(id, query.page ?? 1);
  }

  // GET /collaborators/:id : profil public d'un collaborateur (CV, note, tâches terminées)
  @Get('collaborators/:id')
  profile(@Param('id', ParseIntPipe) id: number) {
    return this.reviews.getCollaboratorProfile(id);
  }
}
