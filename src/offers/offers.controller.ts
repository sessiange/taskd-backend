// Routes des offres (réservées aux délégueurs)
import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { OffersService } from './offers.service.js';
import { CreateOfferDto, ListOffersDto, UpdateOfferDto } from './dto/offer.dto.js';

@Controller('offers')
@UseGuards(AuthGuard, RolesGuard)
@Roles('DELEGATOR')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  // POST /offers : crée une offre
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOfferDto) {
    return this.offers.create(user.userId, dto);
  }

  // GET /offers?page=&status=&q=&sort= : mes offres (5 par page)
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListOffersDto) {
    return this.offers.list(user.userId, query);
  }

  // GET /offers/:id : détail avec tâches
  @Get(':id')
  getOne(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.offers.getOne(user.userId, id);
  }

  // PATCH /offers/:id : modifie l'offre
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateOfferDto) {
    return this.offers.update(user.userId, id, dto);
  }
}
