// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Fonction et liste testées
import { OFFER_STATUSES, deriveOfferStatus } from './offer-status.js';

// Transforme une liste de textes en liste de statuts de tâches (le type exact importe peu pour ces tests)
function statuses(...list: string[]) {
  return list as never;
}

// Calcul du statut d'une offre à partir de ses tâches
describe('US-06 deriveOfferStatus', () => {
  it('Given an offer without tasks, When deriving its status, Then it is a draft', () => {
    const tasks = statuses();

    const result = deriveOfferStatus(tasks);

    expect(result).toBe('DRAFT');
  });

  it('Given only cancelled tasks, When deriving its status, Then it is cancelled', () => {
    const tasks = statuses('CANCELLED', 'CANCELLED');

    const result = deriveOfferStatus(tasks);

    expect(result).toBe('CANCELLED');
  });

  it('Given draft tasks and a cancelled one, When deriving its status, Then cancelled tasks are ignored and it is a draft', () => {
    const tasks = statuses('DRAFT', 'CANCELLED', 'DRAFT');

    const result = deriveOfferStatus(tasks);

    expect(result).toBe('DRAFT');
  });

  it('Given validated and closed tasks, When deriving its status, Then it is completed', () => {
    const tasks = statuses('VALIDATED', 'CLOSED', 'CANCELLED');

    const result = deriveOfferStatus(tasks);

    expect(result).toBe('COMPLETED');
  });

  it('Given a published task, When deriving its status, Then it is open', () => {
    const tasks = statuses('PUBLISHED', 'DRAFT');

    const result = deriveOfferStatus(tasks);

    expect(result).toBe('OPEN');
  });

  it('Given a task being selected next to a validated one, When deriving its status, Then it is open', () => {
    const tasks = statuses('SELECTING', 'VALIDATED');

    const result = deriveOfferStatus(tasks);

    expect(result).toBe('OPEN');
  });

  it('Given tasks in progress or in dispute, When deriving its status, Then it is in progress', () => {
    const tasks = statuses('IN_PROGRESS', 'DISPUTED', 'VALIDATED');

    const result = deriveOfferStatus(tasks);

    expect(result).toBe('IN_PROGRESS');
  });

  it('Given the list of offer statuses, When reading it, Then it has the five expected values', () => {
    const list = OFFER_STATUSES;

    const result = [...list];

    expect(result).toEqual(['DRAFT', 'OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);
  });
});
