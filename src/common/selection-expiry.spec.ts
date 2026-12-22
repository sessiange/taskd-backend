// Outils de test de Vitest (vi sert à créer des faux objets et à figer l'heure)
import { afterEach, describe, expect, it, vi } from 'vitest';
// Fonctions et constante testées
import { SELECTION_HOURS, expireStaleSelections, syncSelectionStatus } from './selection-expiry.js';

// Remet l'horloge normale après chaque test
afterEach(() => {
  vi.useRealTimers();
});

// Fabrique une fausse connexion à la base, avec les candidatures "en retard" données
function buildDb(staleTaskIds: number[], task: { status: string } | null = { status: 'SELECTING' }, kept = 0) {
  return {
    application: {
      findMany: vi.fn().mockResolvedValue(staleTaskIds.map((taskId) => ({ taskId }))),
      updateMany: vi.fn(),
      count: vi.fn().mockResolvedValue(kept),
    },
    task: { findUnique: vi.fn().mockResolvedValue(task), update: vi.fn() },
  };
}

// Expiration des sélections restées sans réponse
describe('US-09 expireStaleSelections', () => {
  it('Given no stale selection, When expiring, Then nothing is updated', async () => {
    const db = buildDb([]);

    await expireStaleSelections(db as never);

    expect(db.application.updateMany).not.toHaveBeenCalled();
  });

  it('Given a stale selection, When expiring, Then it becomes EXPIRED', async () => {
    const db = buildDb([1]);

    await expireStaleSelections(db as never);

    expect(db.application.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'EXPIRED' } }),
    );
  });

  it('Given the current time, When expiring, Then only decisions older than 48 hours are targeted', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-10T12:00:00.000Z'));
    const db = buildDb([1]);

    await expireStaleSelections(db as never);

    expect(db.application.findMany).toHaveBeenCalledWith({
      where: { status: 'ACCEPTED', employeeResponseDate: null, decisionDate: { lt: new Date('2026-01-08T12:00:00.000Z') } },
      select: { taskId: true },
    });
  });

  it('Given a task id, When expiring, Then the search is limited to that task', async () => {
    const db = buildDb([5]);

    await expireStaleSelections(db as never, 5);

    expect(db.application.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ taskId: 5 }) }),
    );
  });

  it('Given several stale selections on two tasks, When expiring, Then each task is synchronised once', async () => {
    const db = buildDb([1, 1, 2]);

    await expireStaleSelections(db as never);

    expect(db.task.findUnique).toHaveBeenCalledTimes(2);
  });

  it('Given the delay constant, When reading it, Then it is 48 hours', () => {
    const hours = SELECTION_HOURS;

    const result = hours;

    expect(result).toBe(48);
  });
});

// Retour d'une tâche "En sélection" vers "Publiée"
describe('US-09 syncSelectionStatus', () => {
  it('Given an unknown task, When synchronising, Then nothing is updated', async () => {
    const db = buildDb([], null);

    await syncSelectionStatus(db as never, 1);

    expect(db.task.update).not.toHaveBeenCalled();
  });

  it('Given a task that is not being selected, When synchronising, Then candidates are not even counted', async () => {
    const db = buildDb([], { status: 'PUBLISHED' });

    await syncSelectionStatus(db as never, 1);

    expect(db.application.count).not.toHaveBeenCalled();
  });

  it('Given a task with a candidate still kept, When synchronising, Then its status is unchanged', async () => {
    const db = buildDb([], { status: 'SELECTING' }, 1);

    await syncSelectionStatus(db as never, 1);

    expect(db.task.update).not.toHaveBeenCalled();
  });

  it('Given a task with no candidate kept anymore, When synchronising, Then it becomes PUBLISHED again', async () => {
    const db = buildDb([], { status: 'SELECTING' }, 0);

    await syncSelectionStatus(db as never, 7);

    expect(db.task.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { status: 'PUBLISHED' } });
  });
});
