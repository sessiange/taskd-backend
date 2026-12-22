// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { TrackingController } from './tracking.controller.js';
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
    mine: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    start: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    setProgress: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    deliver: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    validate: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    close: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    resolve: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    dispute: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new TrackingController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-10 TrackingController', () => {
  it('Given a signed-in user, When listing tracked tasks, Then the service receives the user and the filters', async () => {
    const { controller } = setup();

    const result = await controller.mine(user, query);

    expect(result).toEqual([1, query]);
  });

  it('Given a collaborator, When starting a task, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.start(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a collaborator, When delivering a task, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.deliver(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a delegator, When validating a delivery, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.validate(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a delegator, When closing a task, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.close(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given an administrator, When resolving a dispute, Then the service receives the task and the decision without any user', async () => {
    const { controller } = setup();

    const result = await controller.resolve(5, dto);

    expect(result).toEqual([5, dto]);
  });

  it('Given a signed-in user, When opening a dispute, Then the service receives the user, the task and the reason', async () => {
    const { controller } = setup();

    const result = await controller.dispute(user, 5, dto);

    expect(result).toEqual([1, 5, dto]);
  });
  it('Given a progress of 40 percent, When updating progress, Then only the number is sent to the service', async () => {
    const { controller } = setup();

    const result = await controller.progress(user, 5, { progress: 40 } as never);

    expect(result).toEqual([1, 5, 40]);
  });
});

// Routes, rôles et gardes
describe('US-10 TrackingController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = TrackingController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the mine handler, When reading its contract, Then it is GET /tracking/mine open to any signed-in user', () => {
    const handlerName = 'mine';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'GET /tracking/mine' });
  });

  it('Given the start handler, When reading its contract, Then it is POST /tasks/:id/start reserved to collaborators', () => {
    const handlerName = 'start';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/start', roles: ['COLLABORATOR'] });
  });

  it('Given the progress handler, When reading its contract, Then it is PATCH /tasks/:id/progress reserved to collaborators', () => {
    const handlerName = 'progress';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'PATCH /tasks/:id/progress', roles: ['COLLABORATOR'] });
  });

  it('Given the deliver handler, When reading its contract, Then it is POST /tasks/:id/deliver reserved to collaborators', () => {
    const handlerName = 'deliver';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/deliver', roles: ['COLLABORATOR'] });
  });

  it('Given the validate handler, When reading its contract, Then it is POST /tasks/:id/validate reserved to delegators', () => {
    const handlerName = 'validate';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/validate', roles: ['DELEGATOR'] });
  });

  it('Given the close handler, When reading its contract, Then it is POST /tasks/:id/close reserved to delegators', () => {
    const handlerName = 'close';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/close', roles: ['DELEGATOR'] });
  });

  it('Given the resolve handler, When reading its contract, Then it is POST /tasks/:id/resolve reserved to admins', () => {
    const handlerName = 'resolve';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/resolve', roles: ['ADMIN'] });
  });

  it('Given the dispute handler, When reading its contract, Then it is POST /tasks/:id/dispute open to any signed-in user', () => {
    const handlerName = 'dispute';

    const contract = contractOf(TrackingController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/dispute' });
  });
});
