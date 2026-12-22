// Module Prisma : @Global pour ne pas avoir à l'importer dans chaque module
import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [PrismaService], // Crée le service
  exports: [PrismaService],   // Le rend disponible partout
})
export class PrismaModule {}
