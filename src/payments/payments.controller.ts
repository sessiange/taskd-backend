// Routes de l'historique des paiements
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { ListPaymentsDto, PaymentsService } from './payments.service.js';

@Controller('payments')
@UseGuards(AuthGuard, RolesGuard)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  // GET /payments/mine?status=&page= : mon historique
  @Get('mine')
  mine(@CurrentUser() user: AuthUser, @Query() query: ListPaymentsDto) {
    return this.payments.mine(user.userId, query);
  }
}
