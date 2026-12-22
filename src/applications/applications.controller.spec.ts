// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { ApplicationsController } from './applications.controller.js';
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
    apply: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    listMine: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    withdraw: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    confirm: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    decline: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    listForTask: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    accept: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    refuse: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new ApplicationsController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-09 ApplicationsController', () => {
  it('Given a collaborator, When applying to a task, Then the service receives the user, the task and the body', async () => {
    const { controller } = setup();

    const result = await controller.apply(user, 5, dto);

    expect(result).toEqual([1, 5, dto]);
  });

  it('Given a collaborator, When listing own applications, Then the service receives the user and the filters', async () => {
    const { controller } = setup();

    const result = await controller.listMine(user, query);

    expect(result).toEqual([1, query]);
  });

  it('Given a collaborator, When withdrawing an application, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.withdraw(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a collaborator, When confirming a selection, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.confirm(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a collaborator, When declining a selection, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.decline(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a delegator, When listing the candidates of a task, Then the service receives the user, the task and the filters', async () => {
    const { controller } = setup();

    const result = await controller.listForTask(user, 5, query);

    expect(result).toEqual([1, 5, query]);
  });

  it('Given a delegator, When selecting a candidate, Then the service receives the user, the task, the candidate and the body', async () => {
    const { controller } = setup();

    const result = await controller.accept(user, 5, 9, dto);

    expect(result).toEqual([1, 5, 9, dto]);
  });

  it('Given a delegator, When refusing a candidate, Then the service receives the user, the task, the candidate and the body', async () => {
    const { controller } = setup();

    const result = await controller.refuse(user, 5, 9, dto);

    expect(result).toEqual([1, 5, 9, dto]);
  });
});

// Routes, rôles et gardes
describe('US-09 ApplicationsController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = ApplicationsController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the apply handler, When reading its contract, Then it is POST /tasks/:taskId/applications reserved to collaborators', () => {
    const handlerName = 'apply';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:taskId/applications', roles: ['COLLABORATOR'] });
  });

  it('Given the listMine handler, When reading its contract, Then it is GET /applications/me reserved to collaborators', () => {
    const handlerName = 'listMine';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'GET /applications/me', roles: ['COLLABORATOR'] });
  });

  it('Given the withdraw handler, When reading its contract, Then it is POST /applications/:taskId/withdraw reserved to collaborators', () => {
    const handlerName = 'withdraw';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /applications/:taskId/withdraw', roles: ['COLLABORATOR'] });
  });

  it('Given the confirm handler, When reading its contract, Then it is POST /applications/:taskId/confirm reserved to collaborators', () => {
    const handlerName = 'confirm';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /applications/:taskId/confirm', roles: ['COLLABORATOR'] });
  });

  it('Given the decline handler, When reading its contract, Then it is POST /applications/:taskId/decline reserved to collaborators', () => {
    const handlerName = 'decline';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /applications/:taskId/decline', roles: ['COLLABORATOR'] });
  });

  it('Given the listForTask handler, When reading its contract, Then it is GET /tasks/:taskId/applications reserved to delegators', () => {
    const handlerName = 'listForTask';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'GET /tasks/:taskId/applications', roles: ['DELEGATOR'] });
  });

  it('Given the accept handler, When reading its contract, Then it is POST /tasks/:taskId/applications/:collaboratorId/accept reserved to delegators', () => {
    const handlerName = 'accept';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:taskId/applications/:collaboratorId/accept', roles: ['DELEGATOR'] });
  });

  it('Given the refuse handler, When reading its contract, Then it is POST /tasks/:taskId/applications/:collaboratorId/refuse reserved to delegators', () => {
    const handlerName = 'refuse';

    const contract = contractOf(ApplicationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:taskId/applications/:collaboratorId/refuse', roles: ['DELEGATOR'] });
  });
});
