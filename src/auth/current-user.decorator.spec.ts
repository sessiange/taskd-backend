// Active les métadonnées lues par les tests
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Décorateur testé et type de l'utilisateur connecté
import { CurrentUser } from './current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';

// Classe vide sur laquelle on pose le décorateur, comme le ferait un contrôleur
class Probe {
  handler(): void {}
}

// Récupère la fonction que NestJS appelle pour remplir le paramètre décoré
function factoryOf(): (data: unknown, context: never) => AuthUser {
  // Pose le décorateur sur le premier paramètre de la méthode
  CurrentUser()(Probe.prototype, 'handler', 0);
  // Relit les informations que NestJS a enregistrées pour cette méthode
  const args = Reflect.getMetadata('__routeArguments__', Probe, 'handler') as Record<string, { factory: (data: unknown, context: never) => AuthUser }>;
  return Object.values(args)[0]!.factory;
}

// Décorateur @CurrentUser()
describe('TECH-07 CurrentUser', () => {
  it('Given a request carrying the authenticated user, When the decorator runs, Then it returns that user', () => {
    const auth: AuthUser = { userId: 1, sessionId: 2, roles: ['COLLABORATOR'] };
    const context = { switchToHttp: () => ({ getRequest: () => ({ auth }) }) } as never;

    const result = factoryOf()(undefined, context);

    expect(result).toBe(auth);
  });
});
