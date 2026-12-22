// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { ReviewsController } from './reviews.controller.js';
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
    listForUser: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    getCollaboratorProfile: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new ReviewsController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-12 ReviewsController', () => {
  it('Given a signed-in user, When leaving a review, Then the service receives the user, the task and the body', async () => {
    const { controller } = setup();

    const result = await controller.create(user, 5, dto);

    expect(result).toEqual([1, 5, dto]);
  });

  it('Given a signed-in user, When opening a collaborator profile, Then the service receives the collaborator id', async () => {
    const { controller } = setup();

    const result = await controller.profile(7);

    expect(result).toEqual([7]);
  });
  it('Given a page in the query, When listing reviews of a user, Then that page is sent to the service', async () => {
    const { controller } = setup();

    const result = await controller.listForUser(7, { page: 3 } as never);

    expect(result).toEqual([7, 3]);
  });

  it('Given no page in the query, When listing reviews of a user, Then the first page is requested', async () => {
    const { controller } = setup();

    const result = await controller.listForUser(7, query);

    expect(result).toEqual([7, 1]);
  });
});

// Routes, rôles et gardes
describe('US-12 ReviewsController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = ReviewsController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the create handler, When reading its contract, Then it is POST /tasks/:taskId/reviews open to any signed-in user', () => {
    const handlerName = 'create';

    const contract = contractOf(ReviewsController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:taskId/reviews' });
  });

  it('Given the listForUser handler, When reading its contract, Then it is GET /users/:id/reviews open to any signed-in user', () => {
    const handlerName = 'listForUser';

    const contract = contractOf(ReviewsController, handlerName);

    expect(contract).toEqual({ route: 'GET /users/:id/reviews' });
  });

  it('Given the profile handler, When reading its contract, Then it is GET /collaborators/:id open to any signed-in user', () => {
    const handlerName = 'profile';

    const contract = contractOf(ReviewsController, handlerName);

    expect(contract).toEqual({ route: 'GET /collaborators/:id' });
  });
});
