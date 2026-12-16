// Importe les outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Importe la classe à tester
import { HealthController } from './health.controller.js';

// Groupe de tests, qui commence par l'identifiant du sujet (TECH-01 = santé de l'API)
describe('TECH-01 HealthController', () => {
  // Un test, avec un titre en anglais : Given (contexte), When (action), Then (résultat)
  it('Given a running API, When requesting the health status, Then the status is ok', () => {
    const controller = new HealthController();

    const result = controller.check();

    expect(result.status).toBe('ok');
  });
});