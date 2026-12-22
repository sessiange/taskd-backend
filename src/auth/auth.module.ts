// Module auth : service, guards et contrôleur
import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './auth.guard.js';
import { RolesGuard } from './roles.guard.js';

@Module({
  imports: [UsersModule], // Pour utiliser UsersService
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, RolesGuard],
  // Les autres modules importent AuthModule pour utiliser @UseGuards(AuthGuard, RolesGuard)
  exports: [AuthService, AuthGuard, RolesGuard],
})
export class AuthModule {}
