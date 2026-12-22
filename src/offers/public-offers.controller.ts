// Routes publiques (connecté) : parcourir les offres qui ont encore des tâches ouvertes
import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { OffersService } from './offers.service.js';
import { PublicOffersDto } from './dto/public-offers.dto.js';

@Controller('marketplace/offers')
@UseGuards(AuthGuard, RolesGuard)
export class PublicOffersController {
  constructor(private readonly offers: OffersService) {}

  // GET /marketplace/offers : liste paginée (10 par page)
  @Get()
  list(@Query() query: PublicOffersDto) {
    return this.offers.listPublic(query);
  }

  // GET /marketplace/offers/:id : détail avec ses tâches ouvertes
  @Get(':id')
  getOne(@Param('id', ParseIntPipe) id: number) {
    return this.offers.getPublic(id);
  }
}
