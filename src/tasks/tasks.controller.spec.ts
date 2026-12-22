// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { TasksController } from './tasks.controller.js';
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
    listPublic: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    getDetail: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    update: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    publish: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    cancel: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new TasksController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-07 TasksController', () => {
  it('Given a delegator, When creating a task in an offer, Then the service receives the user, the offer and the body', async () => {
    const { controller } = setup();

    const result = await controller.create(user, 5, dto);

    expect(result).toEqual([1, 5, dto]);
  });

  it('Given a signed-in user, When listing open tasks, Then the service receives the filters', async () => {
    const { controller } = setup();

    const result = await controller.listPublic(query);

    expect(result).toEqual([query]);
  });

  it('Given a signed-in user, When reading a task, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.getDetail(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a delegator, When updating a draft task, Then the service receives the user, the task and the body', async () => {
    const { controller } = setup();

    const result = await controller.update(user, 5, dto);

    expect(result).toEqual([1, 5, dto]);
  });

  it('Given a delegator, When publishing a task, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.publish(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a delegator, When cancelling a task, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.cancel(user, 5);

    expect(result).toEqual([1, 5]);
  });
});

// Routes, rôles et gardes
describe('US-07 TasksController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = TasksController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the create handler, When reading its contract, Then it is POST /offers/:offerId/tasks reserved to delegators', () => {
    const handlerName = 'create';

    const contract = contractOf(TasksController, handlerName);

    expect(contract).toEqual({ route: 'POST /offers/:offerId/tasks', roles: ['DELEGATOR'] });
  });

  it('Given the listPublic handler, When reading its contract, Then it is GET /tasks open to any signed-in user', () => {
    const handlerName = 'listPublic';

    const contract = contractOf(TasksController, handlerName);

    expect(contract).toEqual({ route: 'GET /tasks' });
  });

  it('Given the getDetail handler, When reading its contract, Then it is GET /tasks/:id open to any signed-in user', () => {
    const handlerName = 'getDetail';

    const contract = contractOf(TasksController, handlerName);

    expect(contract).toEqual({ route: 'GET /tasks/:id' });
  });

  it('Given the update handler, When reading its contract, Then it is PATCH /tasks/:id reserved to delegators', () => {
    const handlerName = 'update';

    const contract = contractOf(TasksController, handlerName);

    expect(contract).toEqual({ route: 'PATCH /tasks/:id', roles: ['DELEGATOR'] });
  });

  it('Given the publish handler, When reading its contract, Then it is POST /tasks/:id/publish reserved to delegators', () => {
    const handlerName = 'publish';

    const contract = contractOf(TasksController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/publish', roles: ['DELEGATOR'] });
  });

  it('Given the cancel handler, When reading its contract, Then it is POST /tasks/:id/cancel reserved to delegators', () => {
    const handlerName = 'cancel';

    const contract = contractOf(TasksController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:id/cancel', roles: ['DELEGATOR'] });
  });
});
