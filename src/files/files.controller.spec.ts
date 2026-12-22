// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { FilesController } from './files.controller.js';
// Gestionnaire d'envoi de fichiers (simulé plus bas)
import { FileInterceptor } from '@nestjs/platform-express';
// Gardes attendus sur les routes
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
// Type de l'utilisateur connecté
import type { AuthUser } from '../common/auth-user.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
// Remplace le gestionnaire d'envoi (multer) : on vérifie seulement comment il est configuré
vi.mock('@nestjs/platform-express', () => ({ FileInterceptor: vi.fn(() => class {}) }));

// Utilisateur connecté fictif (id 1, session 2)
const user: AuthUser = { userId: 1, sessionId: 2, roles: ['DELEGATOR'] };
// Faux fichier reçu de multer
const file = { originalname: 'a.pdf' } as never;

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
    upload: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    list: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    download: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    remove: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new FilesController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-08 FilesController', () => {
  it('Given a delegator, When uploading a file, Then the service receives the user, the task and the file', async () => {
    const { controller } = setup();

    const result = await controller.upload(user, 5, file);

    expect(result).toEqual([1, 5, file]);
  });

  it('Given a signed-in user, When listing the files of a task, Then the service receives the user and the task', async () => {
    const { controller } = setup();

    const result = await controller.list(user, 5);

    expect(result).toEqual([1, 5]);
  });

  it('Given a signed-in user, When downloading a file, Then the service receives the user and the file', async () => {
    const { controller } = setup();

    const result = await controller.download(user, 3);

    expect(result).toEqual([1, 3]);
  });

  it('Given a delegator, When removing a file, Then the service receives the user and the file', async () => {
    const { controller } = setup();

    const result = await controller.remove(user, 3);

    expect(result).toEqual([1, 3]);
  });
});

// Routes, rôles et gardes
describe('US-08 FilesController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = FilesController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the upload handler, When reading its contract, Then it is POST /tasks/:taskId/files reserved to delegators', () => {
    const handlerName = 'upload';

    const contract = contractOf(FilesController, handlerName);

    expect(contract).toEqual({ route: 'POST /tasks/:taskId/files', roles: ['DELEGATOR'] });
  });

  it('Given the list handler, When reading its contract, Then it is GET /tasks/:taskId/files open to any signed-in user', () => {
    const handlerName = 'list';

    const contract = contractOf(FilesController, handlerName);

    expect(contract).toEqual({ route: 'GET /tasks/:taskId/files' });
  });

  it('Given the download handler, When reading its contract, Then it is GET /files/:id/download open to any signed-in user', () => {
    const handlerName = 'download';

    const contract = contractOf(FilesController, handlerName);

    expect(contract).toEqual({ route: 'GET /files/:id/download' });
  });

  it('Given the remove handler, When reading its contract, Then it is DELETE /files/:id reserved to delegators', () => {
    const handlerName = 'remove';

    const contract = contractOf(FilesController, handlerName);

    expect(contract).toEqual({ route: 'DELETE /files/:id', roles: ['DELEGATOR'], status: 204 });
  });

  it('Given the upload route, When reading how it was decorated, Then the file field is limited to 10 MB', () => {
    const interceptor = vi.mocked(FileInterceptor);

    const calls = interceptor.mock.calls;

    expect(calls).toEqual([['file', { limits: { fileSize: 10 * 1024 * 1024 } }]]);
  });
});
