// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Service testé
import { PrismaService } from './prisma.service.js';

// Remplace le client Prisma : aucune connexion à une vraie base
vi.mock('@prisma/client', () => ({
  PrismaClient: class {
    $connect = vi.fn().mockResolvedValue(undefined);
    $disconnect = vi.fn().mockResolvedValue(undefined);
  },
}));

// Cycle de vie de la connexion
describe('TECH-06 PrismaService', () => {
  it('Given a new service, When the module starts, Then the connection is opened', async () => {
    const service = new PrismaService();
    const connect = vi.spyOn(service, '$connect');

    await service.onModuleInit();

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('Given a new service, When the module stops, Then the connection is closed', async () => {
    const service = new PrismaService();
    const disconnect = vi.spyOn(service, '$disconnect');

    await service.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('Given a new service, When the module starts, Then the connection is not closed', async () => {
    const service = new PrismaService();
    const disconnect = vi.spyOn(service, '$disconnect');

    await service.onModuleInit();

    expect(disconnect).not.toHaveBeenCalled();
  });
});
