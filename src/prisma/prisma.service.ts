// Service Prisma : une seule connexion à la base, partagée par toute l'application
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  // Ouvre la connexion au démarrage de l'application
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  // Ferme proprement la connexion à l'arrêt
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
