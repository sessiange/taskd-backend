// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Sert à relire les métadonnées posées par le décorateur
import { Reflector } from '@nestjs/core';
// Éléments testés
import { ROLES_KEY, Roles } from './roles.decorator.js';

// Contrôleur d'essai : une route réservée aux délégueurs et aux admins, une route libre
class SampleController {
  @Roles('DELEGATOR', 'ADMIN')
  restricted() {
    return 'restricted';
  }

  open() {
    return 'open';
  }
}

// Décorateur @Roles
describe('US-05 Roles decorator', () => {
  it('Given a route decorated with roles, When reading its metadata, Then the roles are stored', () => {
    const reflector = new Reflector();

    const result = reflector.get(ROLES_KEY, Reflect.get(SampleController.prototype, 'restricted') as () => string);

    expect(result).toEqual(['DELEGATOR', 'ADMIN']);
  });

  it('Given a route without decorator, When reading its metadata, Then nothing is stored', () => {
    const reflector = new Reflector();

    const result = reflector.get(ROLES_KEY, Reflect.get(SampleController.prototype, 'open') as () => string);

    expect(result).toBeUndefined();
  });

  it('Given the metadata key, When reading it, Then it is "roles"', () => {
    const key = ROLES_KEY;

    const result = key;

    expect(result).toBe('roles');
  });
});
