// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { NotificationsController } from './notifications.controller.js';
// Gardes attendus sur les routes
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
// Type de l'utilisateur connecté
import type { AuthUser } from '../common/auth-user.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Utilisateur connecté fictif (id 1, session 2)
const user: AuthUser = { userId: 1, sessionId: 2, roles: ['DELEGATOR'] };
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
    list: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    unreadCount: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    markAllRead: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    markRead: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new NotificationsController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-14 NotificationsController', () => {
  it('Given a signed-in user, When counting unread notifications, Then the service receives the user', async () => {
    const { controller } = setup();

    const result = await controller.unreadCount(user);

    expect(result).toEqual([1]);
  });

  it('Given a signed-in user, When marking everything as read, Then the service receives the user', async () => {
    const { controller } = setup();

    const result = await controller.readAll(user);

    expect(result).toEqual([1]);
  });

  it('Given a signed-in user, When marking one notification as read, Then the service receives the user and the notification', async () => {
    const { controller } = setup();

    const result = await controller.read(user, 5);

    expect(result).toEqual([1, 5]);
  });
  it('Given unread=true in the query, When listing notifications, Then only unread ones are requested', async () => {
    const { controller } = setup();

    const result = await controller.list(user, { unread: true } as never);

    expect(result).toEqual([1, { unread: true }, true]);
  });

  it('Given no unread filter, When listing notifications, Then all notifications are requested', async () => {
    const { controller } = setup();

    const result = await controller.list(user, query);

    expect(result).toEqual([1, query, false]);
  });
});

// Routes, rôles et gardes
describe('US-14 NotificationsController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = NotificationsController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the list handler, When reading its contract, Then it is GET /notifications open to any signed-in user', () => {
    const handlerName = 'list';

    const contract = contractOf(NotificationsController, handlerName);

    expect(contract).toEqual({ route: 'GET /notifications' });
  });

  it('Given the unreadCount handler, When reading its contract, Then it is GET /notifications/unread-count open to any signed-in user', () => {
    const handlerName = 'unreadCount';

    const contract = contractOf(NotificationsController, handlerName);

    expect(contract).toEqual({ route: 'GET /notifications/unread-count' });
  });

  it('Given the readAll handler, When reading its contract, Then it is POST /notifications/read-all open to any signed-in user', () => {
    const handlerName = 'readAll';

    const contract = contractOf(NotificationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /notifications/read-all', status: 204 });
  });

  it('Given the read handler, When reading its contract, Then it is POST /notifications/:id/read open to any signed-in user', () => {
    const handlerName = 'read';

    const contract = contractOf(NotificationsController, handlerName);

    expect(contract).toEqual({ route: 'POST /notifications/:id/read', status: 204 });
  });
});
