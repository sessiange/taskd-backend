// Module utilisateurs
import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';

@Module({
  providers: [UsersService],
  exports: [UsersService], // Utilisé par AuthModule
})
export class UsersModule {}
