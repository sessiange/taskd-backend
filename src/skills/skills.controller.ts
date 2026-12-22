// Routes du référentiel de compétences
import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { SkillsService } from './skills.service.js';
import { CreateSkillDto, ListSkillsDto, UpdateSkillDto } from './dto/skill.dto.js';

@Controller('skills')
@UseGuards(AuthGuard, RolesGuard) // Toutes les routes exigent une connexion
export class SkillsController {
  constructor(private readonly skills: SkillsService) {}

  // GET /skills?q=&all= : liste (tout utilisateur connecté)
  @Get()
  list(@Query() query: ListSkillsDto, @CurrentUser() user: AuthUser) {
    // "all" n'est honoré que pour un admin
    const includeInactive = !!query.all && user.roles.includes('ADMIN');
    return this.skills.list(query.q, includeInactive);
  }

  // POST /skills : ajout (admin)
  @Post()
  @Roles('ADMIN')
  create(@Body() dto: CreateSkillDto) {
    return this.skills.create(dto);
  }

  // PATCH /skills/:id : renommer ou (dés)activer (admin)
  @Patch(':id')
  @Roles('ADMIN')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateSkillDto) {
    return this.skills.update(id, dto);
  }
}
