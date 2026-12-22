// Active les métadonnées lues par les tests (routes, rôles, gardes)
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Verbes HTTP : permet d'afficher GET ou POST au lieu d'un numéro
import { RequestMethod } from '@nestjs/common';
// Contrôleur testé et garde attendu
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
// Type de l'utilisateur connecté
import type { AuthUser } from '../common/auth-user.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Utilisateur connecté fictif (id 1, session 2)
const user: AuthUser = { userId: 1, sessionId: 2, roles: ['DELEGATOR'] };
// Faux corps de requête : seul son passage au service nous intéresse
const dto = { marker: 'dto' } as never;

// Lit ce que les décorateurs ont posé sur une route : verbe, chemin, code HTTP et gardes
function contractOf(handlerName: string) {
  // Méthode du contrôleur qui porte les décorateurs
  const handler = Reflect.getOwnPropertyDescriptor(AuthController.prototype, handlerName)?.value as object;
  // Chemin du contrôleur puis chemin de la méthode
  const base = Reflect.getMetadata('path', AuthController) as string;
  const sub = Reflect.getMetadata('path', handler) as string;
  return {
    route: `${RequestMethod[Reflect.getMetadata('method', handler) as number]} /${base}/${sub}`,
    status: Reflect.getMetadata('__httpCode__', handler) as number | undefined,
    guards: Reflect.getMetadata('__guards__', handler) as unknown[] | undefined,
  };
}

// Crée un contrôleur neuf avec un faux service
function setup() {
  const service = {
    register: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    login: vi.fn((...args: unknown[]) => Promise.resolve(args)),
    logout: vi.fn().mockResolvedValue(undefined),
    me: vi.fn((...args: unknown[]) => Promise.resolve(args)),
  };
  const controller = new AuthController(service as never);
  return { controller, service };
}

// Inscription
describe('US-03 AuthController', () => {
  it('Given a registration form, When registering, Then the service receives the body', async () => {
    const { controller } = setup();

    const result = await controller.register(dto);

    expect(result).toEqual([dto]);
  });

  it('Given the register handler, When reading its contract, Then it is a public POST /auth/register', () => {
    const handlerName = 'register';

    const contract = contractOf(handlerName);

    expect(contract).toEqual({ route: 'POST /auth/register' });
  });
});

// Connexion, déconnexion et identité
describe('US-05 AuthController', () => {
  it('Given credentials, When logging in, Then the service receives the body', async () => {
    const { controller } = setup();

    const result = await controller.login(dto);

    expect(result).toEqual([dto]);
  });

  it('Given a signed-in user, When logging out, Then the current session is invalidated', async () => {
    const { controller, service } = setup();

    await controller.logout(user);

    expect(service.logout).toHaveBeenCalledWith(2);
  });

  it('Given a signed-in user, When asking who they are, Then the service receives the user id', async () => {
    const { controller } = setup();

    const result = await controller.me(user);

    expect(result).toEqual([1]);
  });

  it('Given the login handler, When reading its contract, Then it is a public POST /auth/login answering 200', () => {
    const handlerName = 'login';

    const contract = contractOf(handlerName);

    expect(contract).toEqual({ route: 'POST /auth/login', status: 200 });
  });

  it('Given the logout handler, When reading its contract, Then it needs a session and answers 204', () => {
    const handlerName = 'logout';

    const contract = contractOf(handlerName);

    expect(contract).toEqual({ route: 'POST /auth/logout', status: 204, guards: [AuthGuard] });
  });

  it('Given the me handler, When reading its contract, Then it needs a session', () => {
    const handlerName = 'me';

    const contract = contractOf(handlerName);

    expect(contract).toEqual({ route: 'GET /auth/me', guards: [AuthGuard] });
  });
});
