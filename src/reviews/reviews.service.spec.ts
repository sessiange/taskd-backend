// Outils de test de Vitest (vi sert à créer des faux objets)
import { beforeEach, describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { BadRequestException, NotFoundException } from '@nestjs/common';
// Sert à fabriquer l'erreur "valeur déjà utilisée" de Prisma
import { Prisma } from '@prisma/client';
// Classe testée et fonction remplacée plus bas
import { ReviewsService } from './reviews.service.js';
import { notify } from '../common/notify.js';

// Remplace les fichiers qui touchent à la base : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
vi.mock('../common/notify.js', () => ({ notify: vi.fn() }));

// Remet les compteurs d'appels à zéro avant chaque test
beforeEach(() => {
  vi.clearAllMocks();
});

// Tâche validée, dont le délégueur est l'utilisateur 1 et le seul collaborateur l'utilisateur 7
function reviewTask(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    status: 'VALIDATED',
    offer: { delegatorId: 1 },
    applications: [{ collaboratorId: 7 }],
    ...overrides,
  };
}

// Crée un service neuf avec une fausse base de données
function setup() {
  const prisma = {
    task: { findUnique: vi.fn().mockResolvedValue(reviewTask()), count: vi.fn().mockResolvedValue(0) },
    review: {
      create: vi.fn().mockResolvedValue({ id: 20 }),
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      aggregate: vi.fn().mockResolvedValue({ _avg: { rating: null }, _count: 0 }),
    },
    collaborator: { findUnique: vi.fn() },
    // Exécute en parallèle les opérations d'une transaction
    $transaction: vi.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  };
  const service = new ReviewsService(prisma as never);
  return { service, prisma };
}

// Erreur "avis déjà laissé" de Prisma
function duplicateError() {
  return new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: '6' });
}

// Laisser un avis
describe('US-12 ReviewsService.create', () => {
  it('Given an unknown task, When leaving a review, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(null);

    const result = service.create(1, 5, { rating: 5 } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a task still in progress, When leaving a review, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(reviewTask({ status: 'IN_PROGRESS' }));

    const result = service.create(1, 5, { rating: 5 } as never);

    await expect(result).rejects.toThrow("On ne peut laisser un avis qu'après la validation de la tâche");
  });

  it('Given a closed task, When leaving a review, Then the review is accepted', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(reviewTask({ status: 'CLOSED' }));

    await service.create(1, 5, { rating: 5 } as never);

    expect(prisma.review.create).toHaveBeenCalledTimes(1);
  });

  it('Given a delegator and a single collaborator, When leaving a review, Then that collaborator is the target', async () => {
    const { service, prisma } = setup();

    await service.create(1, 5, { rating: 4 } as never);

    expect(prisma.review.create).toHaveBeenCalledWith({
      data: { taskId: 5, authorId: 1, targetId: 7, rating: 4, comment: '' },
    });
  });

  it('Given a comment, When leaving a review, Then it is stored with the review', async () => {
    const { service, prisma } = setup();

    await service.create(1, 5, { rating: 4, comment: 'Great job' } as never);

    expect(prisma.review.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ comment: 'Great job' }),
    });
  });

  it('Given two collaborators and no target, When the delegator leaves a review, Then the target is requested', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(reviewTask({ applications: [{ collaboratorId: 7 }, { collaboratorId: 8 }] }));

    const result = service.create(1, 5, { rating: 4 } as never);

    await expect(result).rejects.toThrow('Précisez targetId (collaborateur évalué)');
  });

  it('Given two collaborators and a chosen target, When the delegator leaves a review, Then the chosen one is rated', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(reviewTask({ applications: [{ collaboratorId: 7 }, { collaboratorId: 8 }] }));

    await service.create(1, 5, { rating: 4, targetId: 8 } as never);

    expect(prisma.review.create).toHaveBeenCalledWith({ data: expect.objectContaining({ targetId: 8 }) });
  });

  it('Given a target who did not work on the task, When the delegator leaves a review, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.create(1, 5, { rating: 4, targetId: 99 } as never);

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given a collaborator of the task, When leaving a review, Then the delegator is the target', async () => {
    const { service, prisma } = setup();

    await service.create(7, 5, { rating: 5 } as never);

    expect(prisma.review.create).toHaveBeenCalledWith({
      data: { taskId: 5, authorId: 7, targetId: 1, rating: 5, comment: '' },
    });
  });

  it('Given a stranger to the task, When leaving a review, Then access is forbidden', async () => {
    const { service } = setup();

    const result = service.create(99, 5, { rating: 5 } as never);

    await expect(result).rejects.toThrow('Vous ne participez pas à cette tâche');
  });

  it('Given a valid review, When it is saved, Then the target is notified with the rating', async () => {
    const { service, prisma } = setup();

    await service.create(1, 5, { rating: 4 } as never);

    expect(notify).toHaveBeenCalledWith(prisma, 7, 'REVIEW_RECEIVED', 'Vous avez reçu un avis (4/5)', '/profile');
  });

  it('Given a valid review, When it is saved, Then the created review is returned', async () => {
    const { service } = setup();

    const result = await service.create(1, 5, { rating: 4 } as never);

    expect(result).toEqual({ id: 20 });
  });

  it('Given a review already left, When leaving it again, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.review.create.mockRejectedValue(duplicateError());

    const result = service.create(1, 5, { rating: 4 } as never);

    await expect(result).rejects.toThrow('Vous avez déjà laissé un avis pour cette tâche');
  });

  it('Given an unknown database error, When leaving a review, Then it is propagated', async () => {
    const { service, prisma } = setup();
    prisma.review.create.mockRejectedValue(new Error('db down'));

    const result = service.create(1, 5, { rating: 4 } as never);

    await expect(result).rejects.toThrow('db down');
  });
});

// Avis reçus par un utilisateur
describe('US-12 ReviewsService.listForUser', () => {
  it('Given a user, When listing reviews, Then only reviews about that user are counted', async () => {
    const { service, prisma } = setup();

    await service.listForUser(7, 1);

    expect(prisma.review.count).toHaveBeenCalledWith({ where: { targetId: 7 } });
  });

  it('Given page 2, When listing reviews, Then ten reviews are skipped', async () => {
    const { service, prisma } = setup();

    await service.listForUser(7, 2);

    expect(prisma.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('Given reviews, When listing them, Then the average rating is added', async () => {
    const { service, prisma } = setup();
    prisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4.2 } });

    const result = await service.listForUser(7, 1);

    expect(result.average).toBe(4.2);
  });

  it('Given 25 reviews, When listing them, Then the meta announces three pages', async () => {
    const { service, prisma } = setup();
    prisma.review.count.mockResolvedValue(25);

    const result = await service.listForUser(7, 1);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });

  it('Given a page of reviews, When listing them, Then the rows are returned as data', async () => {
    const { service, prisma } = setup();
    prisma.review.findMany.mockResolvedValue([{ id: 1 }, { id: 2 }]);

    const result = await service.listForUser(7, 1);

    expect(result.data).toEqual([{ id: 1 }, { id: 2 }]);
  });
});

// Profil public d'un collaborateur
describe('US-12 ReviewsService.getCollaboratorProfile', () => {
  // Collaborateur fictif complet
  const collaborator = { user: { id: 7 }, jobProfiles: [{ title: 'Dev' }], cv: { id: 1 } };

  it('Given an unknown collaborator, When reading the profile, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.collaborator.findUnique.mockResolvedValue(null);

    const result = service.getCollaboratorProfile(7);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a collaborator id, When reading the profile, Then the search is made on the user id', async () => {
    const { service, prisma } = setup();
    prisma.collaborator.findUnique.mockResolvedValue(collaborator);

    await service.getCollaboratorProfile(7);

    expect(prisma.collaborator.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 7 } }));
  });

  it('Given reviews and finished tasks, When reading the profile, Then the summary is built', async () => {
    const { service, prisma } = setup();
    prisma.collaborator.findUnique.mockResolvedValue(collaborator);
    prisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4 }, _count: 2 });
    prisma.task.count.mockResolvedValue(3);

    const result = await service.getCollaboratorProfile(7);

    expect(result).toEqual({
      user: { id: 7 },
      jobProfiles: [{ title: 'Dev' }],
      cv: { id: 1 },
      rating: 4,
      reviewsCount: 2,
      completedTasks: 3,
    });
  });

  it('Given a collaborator, When reading the profile, Then only validated or closed tasks are counted as completed', async () => {
    const { service, prisma } = setup();
    prisma.collaborator.findUnique.mockResolvedValue(collaborator);

    await service.getCollaboratorProfile(7);

    expect(prisma.task.count).toHaveBeenCalledWith({
      where: {
        status: { in: ['VALIDATED', 'CLOSED'] },
        applications: { some: { collaboratorId: 7, status: 'ACCEPTED', employeeResponseDate: { not: null } } },
      },
    });
  });

  it('Given a collaborator, When reading the profile, Then the rating is computed on reviews about them', async () => {
    const { service, prisma } = setup();
    prisma.collaborator.findUnique.mockResolvedValue(collaborator);

    await service.getCollaboratorProfile(7);

    expect(prisma.review.aggregate).toHaveBeenCalledWith({
      where: { targetId: 7 },
      _avg: { rating: true },
      _count: true,
    });
  });
});
