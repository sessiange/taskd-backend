// Module offres
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';

@Module({
  imports: [AuthModule],
  controllers: [OffersController],
  providers: [OffersService],
})
export class OffersModule {}
