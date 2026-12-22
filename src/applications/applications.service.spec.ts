// Outils de test de Vitest (vi sert à créer des faux objets)
import { beforeEach, describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
// Sert à fabriquer l'erreur "valeur déjà utilisée" de Prisma
import { Prisma } from '@prisma/client';
// Classe testée et fonctions remplacées plus bas
import { ApplicationsService } from './applications.service.js';
import { expireStaleSelections, syncSelectionStatus } from '../common/selection-expiry.js';
import { notify } from '../common/notify.js';

// Remplace les fichiers qui touchent à la base ou à d'autres modules : ils ont leurs propres tests
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
vi.mock('../profile/profile.service.js', () => ({ ProfileService: class {} }));
vi.mock('../common/selection-expiry.js', () => ({ expireStaleSelections: vi.fn(), syncSelectionStatus: vi.fn() }));
vi.mock('../common/notify.js', () => ({ notify: vi.fn() }));

// Remet les compteurs d'appels à zéro avant chaque test
beforeEach(() => {
  vi.clearAllMocks();
});

// Échéances fixes pour les tests
const FUTURE = new Date('2999-01-01T00:00:00.000Z');
const PAST = new Date('2000-01-01T00:00:00.000Z');

// Clé qui désigne une candidature (collaborateur 2, tâche 5)
const KEY = { collaboratorId_taskId: { collaboratorId: 2, taskId: 5 } };

// Tâche ouverte, vue par un collaborateur qui postule
function openTask(overrides: Record<string, unknown> = {}) {
  return { id: 5, name: 'Landing', status: 'PUBLISHED', deadline: FUTURE, offer: { delegatorId: 1 }, ...overrides };
}

// Candidature fictive : envoyée par défaut
function application(overrides: Record<string, unknown> = {}) {
  return { status: 'SENT', employeeResponseDate: null, agreedAmount: null, motivationMessage: 'Hi', ...overrides };
}

// Candidature retenue, en attente de réponse du collaborateur
function selected(overrides: Record<string, unknown> = {}) {
  return application({ status: 'ACCEPTED', agreedAmount: 150, ...overrides });
}

// Crée un service neuf avec une fausse base de données et un faux service de profil
function setup() {
  // Fausse transaction : exécute une liste d'opérations, ou une fonction qui reçoit la base
  const transaction = vi.fn();
  const prisma = {
    task: {
      findUnique: vi.fn().mockResolvedValue(openTask()),
      findFirst: vi.fn().mockResolvedValue({ id: 5 }),
      // Tâche lue par accept, confirm, decline et refuse
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        name: 'Landing',
        status: 'PUBLISHED',
        minBudget: 100,
        maxBudget: 200,
        placesCount: 2,
        offer: { delegatorId: 1 },
      }),
      update: vi.fn(),
    },
    application: {
      create: vi.fn().mockResolvedValue({ id: 9 }),
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(application()),
      update: vi.fn().mockResolvedValue({ id: 9 }),
      updateMany: vi.fn(),
    },
    payment: { create: vi.fn() },
    quiz: { findUnique: vi.fn().mockResolvedValue(null) },
    quizAttempt: { findMany: vi.fn().mockResolvedValue([]) },
    review: { groupBy: vi.fn().mockResolvedValue([]) },
    $queryRaw: vi.fn(),
    $transaction: transaction,
  };
  transaction.mockImplementation((arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (db: unknown) => unknown)(prisma),
  );
  const profile = { isComplete: vi.fn().mockResolvedValue(true) };
  const service = new ApplicationsService(prisma as never, profile as never);
  return { service, prisma, profile };
}

// Erreur "candidature déjà existante" de Prisma
function duplicateError() {
  return new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: '6' });
}

// Postuler
describe('US-09 ApplicationsService.apply', () => {
  it('Given a task id, When applying, Then stale selections are expired first', async () => {
    const { service, prisma } = setup();

    await service.apply(2, 5, {} as never);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma, 5);
  });

  it('Given an incomplete profile, When applying, Then access is forbidden', async () => {
    const { service, profile } = setup();
    profile.isComplete.mockResolvedValue(false);

    const result = service.apply(2, 5, {} as never);

    await expect(result).rejects.toThrow('Complétez votre profil (profil métier et CV) avant de postuler');
  });

  it('Given an unknown task, When applying, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(null);

    const result = service.apply(2, 5, {} as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given the delegator own task, When applying, Then access is forbidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(openTask({ offer: { delegatorId: 2 } }));

    const result = service.apply(2, 5, {} as never);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a draft task, When applying, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(openTask({ status: 'DRAFT' }));

    const result = service.apply(2, 5, {} as never);

    await expect(result).rejects.toThrow('Cette tâche n\'accepte pas de candidatures');
  });

  it('Given a task being selected, When applying, Then the application is accepted', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(openTask({ status: 'SELECTING' }));

    await service.apply(2, 5, {} as never);

    expect(prisma.application.create).toHaveBeenCalledTimes(1);
  });

  it('Given a deadline in the past, When applying, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(openTask({ deadline: PAST }));

    const result = service.apply(2, 5, {} as never);

    await expect(result).rejects.toThrow('La date limite de cette tâche est dépassée');
  });

  it('Given a motivation message, When applying, Then it is stored with the application', async () => {
    const { service, prisma } = setup();

    await service.apply(2, 5, { motivationMessage: 'Hello' } as never);

    expect(prisma.application.create).toHaveBeenCalledWith({
      data: { collaboratorId: 2, taskId: 5, motivationMessage: 'Hello' },
    });
  });

  it('Given no motivation message, When applying, Then an empty text is stored', async () => {
    const { service, prisma } = setup();

    await service.apply(2, 5, {} as never);

    expect(prisma.application.create).toHaveBeenCalledWith({
      data: { collaboratorId: 2, taskId: 5, motivationMessage: '' },
    });
  });

  it('Given a valid application, When applying, Then the delegator is notified', async () => {
    const { service, prisma } = setup();

    await service.apply(2, 5, {} as never);

    expect(notify).toHaveBeenCalledWith(
      prisma, 1, 'APPLICATION_RECEIVED', expect.stringContaining('Landing'), '/tasks/5',
    );
  });

  it('Given a valid application, When applying, Then the created application is returned', async () => {
    const { service } = setup();

    const result = await service.apply(2, 5, {} as never);

    expect(result).toEqual({ id: 9 });
  });

  it('Given an application already sent, When applying again, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.application.create.mockRejectedValue(duplicateError());

    const result = service.apply(2, 5, {} as never);

    await expect(result).rejects.toThrow('Vous avez déjà postulé à cette tâche');
  });

  it('Given an unknown database error, When applying, Then it is propagated', async () => {
    const { service, prisma } = setup();
    prisma.application.create.mockRejectedValue(new Error('db down'));

    const result = service.apply(2, 5, {} as never);

    await expect(result).rejects.toThrow('db down');
  });
});

// Mes candidatures
describe('US-09 ApplicationsService.listMine', () => {
  it('Given a list request, When listing, Then stale selections are expired first', async () => {
    const { service, prisma } = setup();

    await service.listMine(2, {} as never);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma);
  });

  it('Given no filter, When listing, Then only my applications are counted', async () => {
    const { service, prisma } = setup();

    await service.listMine(2, {} as never);

    expect(prisma.application.count).toHaveBeenCalledWith({ where: { collaboratorId: 2 } });
  });

  it('Given a status filter, When listing, Then it is added to the search', async () => {
    const { service, prisma } = setup();

    await service.listMine(2, { status: 'SENT' } as never);

    expect(prisma.application.count).toHaveBeenCalledWith({ where: { collaboratorId: 2, status: 'SENT' } });
  });

  it('Given page 2, When listing, Then ten applications are skipped', async () => {
    const { service, prisma } = setup();

    await service.listMine(2, { page: 2 } as never);

    expect(prisma.application.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10, orderBy: { applicationDate: 'desc' } }),
    );
  });

  it('Given 25 applications, When listing, Then the meta announces three pages', async () => {
    const { service, prisma } = setup();
    prisma.application.count.mockResolvedValue(25);

    const result = await service.listMine(2, {} as never);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });
});

// Retirer sa candidature
describe('US-09 ApplicationsService.withdraw', () => {
  it('Given no application, When withdrawing, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(null);

    const result = service.withdraw(2, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given an application already handled, When withdrawing, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(application({ status: 'ACCEPTED' }));

    const result = service.withdraw(2, 5);

    await expect(result).rejects.toThrow('Seule une candidature envoyée peut être retirée');
  });

  it('Given a sent application, When withdrawing, Then it becomes WITHDRAWN with a date', async () => {
    const { service, prisma } = setup();

    await service.withdraw(2, 5);

    expect(prisma.application.update).toHaveBeenCalledWith({
      where: KEY,
      data: { status: 'WITHDRAWN', withdrawalDate: expect.any(Date) },
    });
  });
});

// Confirmer sa sélection
describe('US-10 ApplicationsService.confirm', () => {
  it('Given a selection, When confirming, Then the task row is locked', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.confirm(2, 5);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('Given a selection, When confirming, Then late selections are expired first', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.confirm(2, 5);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma, 5);
  });

  it('Given no application, When confirming, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(null);

    const result = service.confirm(2, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given an expired selection, When confirming, Then the 48 hours delay is reported', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(application({ status: 'EXPIRED' }));

    const result = service.confirm(2, 5);

    await expect(result).rejects.toThrow('Le délai de 48 h pour répondre est dépassé');
  });

  it('Given an application that was not selected, When confirming, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.confirm(2, 5);

    await expect(result).rejects.toThrow('Aucune sélection en attente de réponse pour cette tâche');
  });

  it('Given a selection already answered, When confirming again, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected({ employeeResponseDate: new Date() }));

    const result = service.confirm(2, 5);

    await expect(result).rejects.toThrow(ConflictException);
  });

  it('Given a selection, When confirming, Then the response date is recorded', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.confirm(2, 5);

    expect(prisma.application.update).toHaveBeenCalledWith({
      where: KEY,
      data: { employeeResponseDate: expect.any(Date) },
    });
  });

  it('Given an agreed amount, When confirming, Then the amount is placed in escrow', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.confirm(2, 5);

    expect(prisma.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        taskId: 5, delegatorId: 1, collaboratorId: 2, amount: 150, status: 'ESCROW',
      }),
    });
  });

  it('Given no agreed amount, When confirming, Then the escrow amount is zero', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected({ agreedAmount: null }));

    await service.confirm(2, 5);

    expect(prisma.payment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ amount: 0 }) });
  });

  it('Given a confirmation, When creating the payment, Then its reference holds the task and the user', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.confirm(2, 5);

    expect(prisma.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ reference: expect.stringMatching(/^PAY-[0-9A-Z]+-5-2$/) }),
    });
  });

  it('Given a confirmation, When it succeeds, Then the delegator is notified', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.confirm(2, 5);

    expect(notify).toHaveBeenCalledWith(
      prisma, 1, 'SELECTION_CONFIRMED', expect.stringContaining('Landing'), '/tracking',
    );
  });

  it('Given one confirmed place out of two, When confirming, Then the task is not assigned yet', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());
    prisma.application.count.mockResolvedValue(1);

    await service.confirm(2, 5);

    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('Given every place confirmed, When confirming, Then the task becomes ASSIGNED', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());
    prisma.application.count.mockResolvedValue(2);

    await service.confirm(2, 5);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'ASSIGNED' } });
  });

  it('Given every place confirmed, When confirming, Then the waiting applications are refused', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());
    prisma.application.count.mockResolvedValue(2);

    await service.confirm(2, 5);

    expect(prisma.application.updateMany).toHaveBeenCalledWith({
      where: { taskId: 5, status: 'SENT' },
      data: { status: 'REFUSED', reasonForRejection: 'Toutes les places sont pourvues', decisionDate: expect.any(Date) },
    });
  });

  it('Given a confirmation, When it succeeds, Then the application is returned with its motivation message', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    const result = await service.confirm(2, 5);

    expect(result).toEqual({ id: 9, motivationMessage: 'Hi' });
  });
});

// Décliner sa sélection
describe('US-10 ApplicationsService.decline', () => {
  it('Given an application that was not selected, When declining, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.decline(2, 5);

    await expect(result).rejects.toThrow(ConflictException);
  });

  it('Given a selection, When declining, Then late selections are expired first', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.decline(2, 5);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma, 5);
  });

  it('Given a selection, When declining, Then it becomes DECLINED with a response date', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.decline(2, 5);

    expect(prisma.application.update).toHaveBeenCalledWith({
      where: KEY,
      data: { status: 'DECLINED', employeeResponseDate: expect.any(Date) },
    });
  });

  it('Given a declined selection, When declining, Then the task status is synchronised', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.decline(2, 5);

    expect(syncSelectionStatus).toHaveBeenCalledWith(prisma, 5);
  });

  it('Given a declined selection, When declining, Then the delegator is notified', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    await service.decline(2, 5);

    expect(notify).toHaveBeenCalledWith(
      prisma, 1, 'SELECTION_DECLINED', expect.stringContaining('Landing'), '/tasks/5',
    );
  });

  it('Given a declined selection, When declining, Then the updated application is returned', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(selected());

    const result = await service.decline(2, 5);

    expect(result).toEqual({ id: 9 });
  });
});

// Liste des candidats d'une tâche
describe('US-11 ApplicationsService.listForTask', () => {
  it('Given a task of another delegator, When listing candidates, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(null);

    const result = service.listForTask(1, 5, {} as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a delegator, When listing candidates, Then ownership is checked on the offer', async () => {
    const { service, prisma } = setup();

    await service.listForTask(1, 5, {} as never);

    expect(prisma.task.findFirst).toHaveBeenCalledWith({
      where: { id: 5, offer: { delegatorId: 1 } },
      select: { id: true },
    });
  });

  it('Given a task, When listing candidates, Then stale selections are expired first', async () => {
    const { service, prisma } = setup();

    await service.listForTask(1, 5, {} as never);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma, 5);
  });

  it('Given a status filter, When listing candidates, Then it is added to the search', async () => {
    const { service, prisma } = setup();

    await service.listForTask(1, 5, { status: 'SENT' } as never);

    expect(prisma.application.count).toHaveBeenCalledWith({ where: { taskId: 5, status: 'SENT' } });
  });

  it('Given page 2, When listing candidates, Then ten candidates are skipped', async () => {
    const { service, prisma } = setup();

    await service.listForTask(1, 5, { page: 2 } as never);

    expect(prisma.application.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10, orderBy: { applicationDate: 'asc' } }),
    );
  });

  it('Given a task without quiz, When listing candidates, Then no attempt is searched and the score is null', async () => {
    const { service, prisma } = setup();
    prisma.application.findMany.mockResolvedValue([{ collaboratorId: 7 }]);

    const result = await service.listForTask(1, 5, {} as never);

    expect(result.data[0]?.quizScore).toBeNull();
  });

  it('Given a task without quiz, When listing candidates, Then quiz attempts are not queried', async () => {
    const { service, prisma } = setup();
    prisma.application.findMany.mockResolvedValue([{ collaboratorId: 7 }]);

    await service.listForTask(1, 5, {} as never);

    expect(prisma.quizAttempt.findMany).not.toHaveBeenCalled();
  });

  it('Given a quiz with an attempt, When listing candidates, Then the score is added', async () => {
    const { service, prisma } = setup();
    prisma.application.findMany.mockResolvedValue([{ collaboratorId: 7 }]);
    prisma.quiz.findUnique.mockResolvedValue({ id: 3 });
    prisma.quizAttempt.findMany.mockResolvedValue([{ collaboratorId: 7, score: 80 }]);

    const result = await service.listForTask(1, 5, {} as never);

    expect(result.data[0]?.quizScore).toBe(80);
  });

  it('Given a candidate with reviews, When listing candidates, Then rating and count are added', async () => {
    const { service, prisma } = setup();
    prisma.application.findMany.mockResolvedValue([{ collaboratorId: 7 }]);
    prisma.review.groupBy.mockResolvedValue([{ targetId: 7, _avg: { rating: 4 }, _count: { _all: 3 } }]);

    const result = await service.listForTask(1, 5, {} as never);

    expect(result.data[0]).toMatchObject({ rating: 4, reviewsCount: 3 });
  });

  it('Given a candidate without review, When listing candidates, Then the rating is null and the count zero', async () => {
    const { service, prisma } = setup();
    prisma.application.findMany.mockResolvedValue([{ collaboratorId: 7 }]);

    const result = await service.listForTask(1, 5, {} as never);

    expect(result.data[0]).toMatchObject({ rating: null, reviewsCount: 0 });
  });

  it('Given 12 candidates, When listing, Then the meta announces two pages', async () => {
    const { service, prisma } = setup();
    prisma.application.count.mockResolvedValue(12);

    const result = await service.listForTask(1, 5, {} as never);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 12, totalPages: 2 });
  });
});

// Sélectionner un candidat
describe('US-11 ApplicationsService.accept', () => {
  it('Given a task of another delegator, When selecting a candidate, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(null);

    const result = service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a selection, When selecting a candidate, Then stale selections are expired first', async () => {
    const { service, prisma } = setup();

    await service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma, 5);
  });

  it('Given a task no longer open, When selecting a candidate, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findUniqueOrThrow.mockResolvedValue({ status: 'ASSIGNED' });

    const result = service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    await expect(result).rejects.toThrow("Cette tâche n'est plus ouverte à la sélection");
  });

  it('Given an unknown application, When selecting a candidate, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(null);

    const result = service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given an application already handled, When selecting a candidate, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(application({ status: 'REFUSED' }));

    const result = service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    await expect(result).rejects.toThrow("Cette candidature n'est plus en attente");
  });

  it('Given an amount below the task minimum, When selecting a candidate, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.accept(1, 5, 7, { agreedAmount: 50 } as never);

    await expect(result).rejects.toThrow('Le montant ne peut pas être inférieur à 100');
  });

  it('Given an amount above the task maximum, When selecting a candidate, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.accept(1, 5, 7, { agreedAmount: 900 } as never);

    await expect(result).rejects.toThrow('Le montant ne peut pas dépasser 200');
  });

  it('Given a task without budget limits, When selecting a candidate, Then any amount is accepted', async () => {
    const { service, prisma } = setup();
    prisma.task.findUniqueOrThrow.mockResolvedValue({
      name: 'Landing', status: 'PUBLISHED', minBudget: null, maxBudget: null, placesCount: 2,
    });

    await service.accept(1, 5, 7, { agreedAmount: 1 } as never);

    expect(prisma.application.update).toHaveBeenCalledTimes(1);
  });

  it('Given every place already taken, When selecting a candidate, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.application.count.mockResolvedValue(2);

    const result = service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    await expect(result).rejects.toThrow('Toutes les places sont déjà attribuées');
  });

  it('Given a free place, When selecting a candidate, Then it becomes ACCEPTED with the agreed amount', async () => {
    const { service, prisma } = setup();

    await service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    expect(prisma.application.update).toHaveBeenCalledWith({
      where: { collaboratorId_taskId: { collaboratorId: 7, taskId: 5 } },
      data: { status: 'ACCEPTED', decisionDate: expect.any(Date), agreedAmount: 150 },
    });
  });

  it('Given a published task, When selecting the first candidate, Then the task becomes SELECTING', async () => {
    const { service, prisma } = setup();

    await service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'SELECTING' } });
  });

  it('Given a task already being selected, When selecting another candidate, Then its status is left alone', async () => {
    const { service, prisma } = setup();
    prisma.task.findUniqueOrThrow.mockResolvedValue({
      name: 'Landing', status: 'SELECTING', minBudget: 100, maxBudget: 200, placesCount: 2,
    });

    await service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('Given a selected candidate, When it succeeds, Then the collaborator is notified', async () => {
    const { service, prisma } = setup();

    await service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    expect(notify).toHaveBeenCalledWith(
      prisma, 7, 'SELECTED', expect.stringContaining('Landing'), '/applications',
    );
  });

  it('Given a selected candidate, When it succeeds, Then the updated application is returned', async () => {
    const { service } = setup();

    const result = await service.accept(1, 5, 7, { agreedAmount: 150 } as never);

    expect(result).toEqual({ id: 9 });
  });
});

// Refuser un candidat
describe('US-11 ApplicationsService.refuse', () => {
  it('Given a task of another delegator, When refusing a candidate, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(null);

    const result = service.refuse(1, 5, 7, {} as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given an unknown application, When refusing a candidate, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(null);

    const result = service.refuse(1, 5, 7, {} as never);

    await expect(result).rejects.toThrow('Candidature introuvable');
  });

  it('Given an application already handled, When refusing a candidate, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.application.findUnique.mockResolvedValue(application({ status: 'ACCEPTED' }));

    const result = service.refuse(1, 5, 7, {} as never);

    await expect(result).rejects.toThrow("Cette candidature n'est plus en attente");
  });

  it('Given a reason, When refusing a candidate, Then it is stored with the refusal', async () => {
    const { service, prisma } = setup();

    await service.refuse(1, 5, 7, { reason: 'Too late' } as never);

    expect(prisma.application.update).toHaveBeenCalledWith({
      where: { collaboratorId_taskId: { collaboratorId: 7, taskId: 5 } },
      data: { status: 'REFUSED', decisionDate: expect.any(Date), reasonForRejection: 'Too late' },
    });
  });

  it('Given no reason, When refusing a candidate, Then no reason is sent to the database', async () => {
    const { service, prisma } = setup();

    await service.refuse(1, 5, 7, {} as never);

    expect(prisma.application.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.not.objectContaining({ reasonForRejection: expect.anything() }) }),
    );
  });

  it('Given a refusal, When it succeeds, Then the collaborator is notified', async () => {
    const { service, prisma } = setup();

    await service.refuse(1, 5, 7, {} as never);

    expect(notify).toHaveBeenCalledWith(
      prisma, 7, 'APPLICATION_REFUSED', expect.stringContaining('Landing'), '/applications',
    );
  });

  it('Given a refusal, When it succeeds, Then the refused application is returned', async () => {
    const { service } = setup();

    const result = await service.refuse(1, 5, 7, {} as never);

    expect(result).toEqual({ id: 9 });
  });
});
