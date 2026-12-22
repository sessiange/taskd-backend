// Routes des quiz
import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { QuizService } from './quiz.service.js';
import { SaveQuizDto, SubmitQuizDto } from './dto/quiz.dto.js';

@Controller('tasks/:taskId/quiz')
@UseGuards(AuthGuard, RolesGuard)
export class QuizController {
  constructor(private readonly quiz: QuizService) {}

  // PUT /tasks/:taskId/quiz : crée ou remplace (délégueur)
  @Put()
  @Roles('DELEGATOR')
  save(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number, @Body() dto: SaveQuizDto) {
    return this.quiz.save(user.userId, taskId, dto);
  }

  // GET /tasks/:taskId/quiz : lire (bonnes réponses visibles du seul propriétaire)
  @Get()
  get(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number) {
    return this.quiz.get(user.userId, taskId);
  }

  // POST /tasks/:taskId/quiz/submit : passer le quiz (collaborateur)
  @Post('submit')
  @Roles('COLLABORATOR')
  submit(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number, @Body() dto: SubmitQuizDto) {
    return this.quiz.submit(user.userId, taskId, dto);
  }

  // GET /tasks/:taskId/quiz/attempts : résultats des candidats (délégueur)
  @Get('attempts')
  @Roles('DELEGATOR')
  attempts(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number) {
    return this.quiz.attempts(user.userId, taskId);
  }
}
