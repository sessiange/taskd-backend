// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { PublicOffersController } from './public-offers.controller.js';
// Gardes attendus sur les routes
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Faux filtres de requête : seul leur passage au service nous intéresse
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
    listPublic: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    getPublic: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new PublicOffersController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-07 PublicOffersController', () => {
  it('Given a signed-in user, When browsing the marketplace, Then the service receives the filters', async () => {
    const { controller } = setup();

    const result = await controller.list(query);

    expect(result).toEqual([query]);
  });

  it('Given a signed-in user, When opening a public offer, Then the service receives the offer id', async () => {
    const { controller } = setup();

    const result = await controller.getOne(5);

    expect(result).toEqual([5]);
  });
});

// Routes, rôles et gardes
describe('US-07 PublicOffersController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = PublicOffersController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the list handler, When reading its contract, Then it is GET /marketplace/offers open to any signed-in user', () => {
    const handlerName = 'list';

    const contract = contractOf(PublicOffersController, handlerName);

    expect(contract).toEqual({ route: 'GET /marketplace/offers' });
  });

  it('Given the getOne handler, When reading its contract, Then it is GET /marketplace/offers/:id open to any signed-in user', () => {
    const handlerName = 'getOne';

    const contract = contractOf(PublicOffersController, handlerName);

    expect(contract).toEqual({ route: 'GET /marketplace/offers/:id' });
  });
});
