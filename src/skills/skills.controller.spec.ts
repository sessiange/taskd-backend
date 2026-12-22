// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé
import { SkillsController } from './skills.controller.js';
// Gardes attendus sur les routes
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
// Type de l'utilisateur connecté
import type { AuthUser } from '../common/auth-user.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Utilisateur connecté fictif (id 1, session 2)
const user: AuthUser = { userId: 1, sessionId: 2, roles: ['DELEGATOR'] };
// Faux corps de requête : seul son passage au service nous intéresse
const dto = { marker: 'dto' } as never;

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
    create: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    update: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new SkillsController(service as never);
  return { controller, service };
}

// Appels au service
describe('US-05 SkillsController', () => {
  it('Given an administrator, When adding a skill, Then the service receives the body', async () => {
    const { controller } = setup();

    const result = await controller.create(dto);

    expect(result).toEqual([dto]);
  });

  it('Given an administrator, When updating a skill, Then the service receives the skill and the body', async () => {
    const { controller } = setup();

    const result = await controller.update(5, dto);

    expect(result).toEqual([5, dto]);
  });
  it('Given an administrator asking for all skills, When listing, Then inactive skills are included', async () => {
    const { controller } = setup();
    const admin: AuthUser = { userId: 1, sessionId: 2, roles: ['ADMIN'] };

    const result = await controller.list({ q: 'py', all: true } as never, admin);

    expect(result).toEqual(['py', true]);
  });

  it('Given a non administrator asking for all skills, When listing, Then inactive skills stay hidden', async () => {
    const { controller } = setup();

    const result = await controller.list({ q: 'py', all: true } as never, user);

    expect(result).toEqual(['py', false]);
  });

  it('Given an administrator without the all option, When listing, Then inactive skills stay hidden', async () => {
    const { controller } = setup();
    const admin: AuthUser = { userId: 1, sessionId: 2, roles: ['ADMIN'] };

    const result = await controller.list({ q: 'py' } as never, admin);

    expect(result).toEqual(['py', false]);
  });

  it('Given no search text, When listing, Then the service receives an undefined text', async () => {
    const { controller } = setup();

    const result = await controller.list({} as never, user);

    expect(result).toEqual([undefined, false]);
  });
});

// Routes, rôles et gardes
describe('US-05 SkillsController security', () => {
  it('Given the controller, When reading its guards, Then authentication and roles are both required', () => {
    const controller = SkillsController;

    const guards = Reflect.getMetadata('__guards__', controller);

    expect(guards).toEqual([AuthGuard, RolesGuard]);
  });

  it('Given the list handler, When reading its contract, Then it is GET /skills open to any signed-in user', () => {
    const handlerName = 'list';

    const contract = contractOf(SkillsController, handlerName);

    expect(contract).toEqual({ route: 'GET /skills' });
  });

  it('Given the create handler, When reading its contract, Then it is POST /skills reserved to admins', () => {
    const handlerName = 'create';

    const contract = contractOf(SkillsController, handlerName);

    expect(contract).toEqual({ route: 'POST /skills', roles: ['ADMIN'] });
  });

  it('Given the update handler, When reading its contract, Then it is PATCH /skills/:id reserved to admins', () => {
    const handlerName = 'update';

    const contract = contractOf(SkillsController, handlerName);

    expect(contract).toEqual({ route: 'PATCH /skills/:id', roles: ['ADMIN'] });
  });
});
