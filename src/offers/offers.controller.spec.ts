// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { OffersController } from './offers.controller.js';
// Gardes attendus sur les routes
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
// Type de l'utilisateur connecté
import type { AuthUser } from '../common/auth-user.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Utilisateur connecté fictif (id 1, session 2)
const user: AuthUser = { userId: 1, sessionId: 2, roles: ['DELEGATOR'] };
// Faux corps et faux filtres de requête : seul leur passage au service nous intéresse
const dto = { marker: 'dto' } as never;
const query = { marker: 'query' } as never;

// Lit ce que les décorateurs ont posé sur une route : verbe, chemin, rôles, code HTTP et gardes
function contractOf(controller: { prototype: object }, handlerName: string) {
  // Méthode du contrôleur qui porte les décorateurs
  const handler = Reflect.getOwnPropertyDescriptor(controller.prototype, handlerName)?.value as object;
  // Chemin du contrôleur puis chemin de la méthode, sans barres en trop
  const parts = [Reflect.getMetadata('path', controller), Reflect.getMetadata('path', handler)] as string[];
  const path = '/' + parts.map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
  // Rôles : ceux de la méthode, sinon ceux de la classe (même règle que RolesGuard)
  const roles = (Reflect.getMetadata('roles', handler) ?? Reflect.getMetadata('roles', controller)) as string[] | undefined;
  return {
    route: `${RequestMethod[Reflect.getMetadata('method', handler) as number]} ${path}`,
    roles,
    status: Reflect.getMetadata('__httpCode__', handler) as number | undefined,
    guards: Reflect.getMetadata('__guards__', handler) as unknown[] | undefined,
  };
}

// Crée un contrôleur neuf avec un faux service dont chaque méthode renvoie ses arguments
function setup() {
  const service = {
    create: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    list: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    getOne: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    update: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new OffersController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-06 OffersController', () => {
  it('Given a delegator, When creating an offer, Then the service receives the user and the body', async () => {
    const { controller } = setup();

    const result = await controller.create(user, dto);

    expect(result).toEqual([1, dto]);
  });

  it('Given a delegator, When listing own offers, Then the service receives the user and the filters', async () => {
    const { controller } = setup();

    const result = await controller.list(user, query);

    expect(result).toEqual([1, query]);
  });

  it('Given a delegator, When reading an offer, Then the service receives the user and the offer', async () => {
    const { controller } = setup();

    const result = await controller.getOne(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a delegator, When updating an offer, Then the service receives the user, the offer and the body', async () => {
    const { controller } = setup();

    const result = await controller.update(user, 5, dto);

    expect(result).toEqual([1, 5, dto]);
  });
});

// Routes, rôles et gardes
describe('US-06 OffersController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = OffersController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the create handler, When reading its contract, Then it is POST /offers reserved to delegators', () => {
    const handlerName = 'create';

    const contract = contractOf(OffersController, handlerName);

    expect(contract).toEqual({ route: 'POST /offers', roles: ['DELEGATOR'] });
  });

  it('Given the list handler, When reading its contract, Then it is GET /offers reserved to delegators', () => {
    const handlerName = 'list';

    const contract = contractOf(OffersController, handlerName);

    expect(contract).toEqual({ route: 'GET /offers', roles: ['DELEGATOR'] });
  });

  it('Given the getOne handler, When reading its contract, Then it is GET /offers/:id reserved to delegators', () => {
    const handlerName = 'getOne';

    const contract = contractOf(OffersController, handlerName);

    expect(contract).toEqual({ route: 'GET /offers/:id', roles: ['DELEGATOR'] });
  });

  it('Given the update handler, When reading its contract, Then it is PATCH /offers/:id reserved to delegators', () => {
    const handlerName = 'update';

    const contract = contractOf(OffersController, handlerName);

    expect(contract).toEqual({ route: 'PATCH /offers/:id', roles: ['DELEGATOR'] });
  });
});
