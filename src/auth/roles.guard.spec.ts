// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Erreur levée quand le rôle manque, et lecteur de métadonnées (le vrai, pas un faux)
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
// Éléments testés
import { RolesGuard } from './roles.guard.js';
import { Roles } from './roles.decorator.js';

// Contrôleur réservé aux admins, avec une route qui ouvre aux délégueurs et une route sans réglage propre
@Roles('ADMIN')
class AdminController {
  @Roles('DELEGATOR')
  delegatorRoute() {
    return 'delegator';
  }

  inheritedRoute() {
    return 'inherited';
  }
}

// Contrôleur sans restriction, avec une route qui déclare une liste vide
class OpenController {
  openRoute() {
    return 'open';
  }

  @Roles()
  emptyRoute() {
    return 'empty';
  }
}

// Lit une méthode d'un contrôleur sans la « détacher » (évite l'avertissement unbound-method du lint)
function handlerOf(controller: { prototype: object }, name: string): () => string {
  return Reflect.get(controller.prototype, name) as () => string;
}

// Fabrique un faux contexte NestJS : la route appelée, sa classe et la requête (avec l'utilisateur connecté)
function buildContext(handler: () => string, controller: new () => object, roles?: string[]) {
  const request = roles ? { auth: { userId: 1, sessionId: 9, roles } } : {};
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as never;
}

// Contrôle des rôles
describe('US-05 RolesGuard', () => {
  it('Given a route without @Roles, When checking access, Then everyone passes', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(OpenController, 'openRoute'), OpenController);

    const result = guard.canActivate(context);

    expect(result).toBe(true);
  });

  it('Given an empty @Roles list, When checking access, Then everyone passes', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(OpenController, 'emptyRoute'), OpenController);

    const result = guard.canActivate(context);

    expect(result).toBe(true);
  });

  it('Given a user with the required role, When checking access, Then access is granted', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(AdminController, 'delegatorRoute'), AdminController, ['DELEGATOR']);

    const result = guard.canActivate(context);

    expect(result).toBe(true);
  });

  it('Given a user with one role among several, When checking access, Then access is granted', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(AdminController, 'delegatorRoute'), AdminController, ['COLLABORATOR', 'DELEGATOR']);

    const result = guard.canActivate(context);

    expect(result).toBe(true);
  });

  it('Given a user without the required role, When checking access, Then access is forbidden', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(AdminController, 'delegatorRoute'), AdminController, ['COLLABORATOR']);

    const result = () => guard.canActivate(context);

    expect(result).toThrow(ForbiddenException);
  });

  it('Given a request without authenticated user, When checking access, Then access is forbidden', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(AdminController, 'delegatorRoute'), AdminController);

    const result = () => guard.canActivate(context);

    expect(result).toThrow("Vous n'avez pas le rôle nécessaire pour cette action");
  });

  it('Given roles on both the route and the class, When checking access, Then the route wins', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(AdminController, 'delegatorRoute'), AdminController, ['ADMIN']);

    const result = () => guard.canActivate(context);

    expect(result).toThrow(ForbiddenException);
  });

  it('Given roles only on the class, When checking access, Then the class roles apply to the route', () => {
    const guard = new RolesGuard(new Reflector());
    const context = buildContext(handlerOf(AdminController, 'inheritedRoute'), AdminController, ['ADMIN']);

    const result = guard.canActivate(context);

    expect(result).toBe(true);
  });
});
