// Outils de test de Vitest (vi sert à créer des faux objets)
import { beforeEach, describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
// Sert à fabriquer l'erreur "valeur déjà utilisée" de Prisma
import { Prisma } from '@prisma/client';
// Classe testée et fonction d'expiration (remplacée plus bas)
import { TasksService } from './tasks.service.js';
import { expireStaleSelections } from '../common/selection-expiry.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
// Remplace l'expiration des sélections : elle a ses propres tests
vi.mock('../common/selection-expiry.js', () => ({ expireStaleSelections: vi.fn() }));

// Remet les compteurs d'appels à zéro avant chaque test
beforeEach(() => {
  vi.clearAllMocks();
});

// Échéances fixes pour les tests
const FUTURE = '2999-01-01T00:00:00.000Z';
const PAST = '2000-01-01T00:00:00.000Z';

// Données valides pour créer une tâche
const validDto = {
  name: 'Landing page',
  description: 'Build it',
  deadline: FUTURE,
  minBudget: 100,
  maxBudget: 200,
  requiredLevel: 'JUNIOR',
  placesCount: 2,
  skillIds: [1, 2],
};

// Tâche appartenant au délégueur, complète et en brouillon
function ownedTask(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    status: 'DRAFT',
    minBudget: 100,
    maxBudget: 200,
    requiredLevel: 'JUNIOR',
    deadline: new Date(FUTURE),
    skills: [{ skillId: 1 }],
    offer: { minBudget: 50, maxBudget: 500 },
    ...overrides,
  };
}

// Tâche chargée par getDetail
function detailTask(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    status: 'PUBLISHED',
    placesCount: 3,
    offer: {
      id: 1,
      name: 'Offer',
      delegatorId: 1,
      delegator: { user: { firstName: 'Ada', lastName: 'Doe', username: 'ada' } },
    },
    skills: [],
    files: [],
    _count: { applications: 1 },
    ...overrides,
  };
}

// Crée un service neuf avec une fausse base de données
function setup() {
  // Fausse transaction : exécute une liste d'opérations, ou une fonction qui reçoit la base
  const transaction = vi.fn();
  const prisma = {
    offer: { findFirst: vi.fn().mockResolvedValue({ id: 1, minBudget: 50, maxBudget: 500 }) },
    skill: { count: vi.fn().mockResolvedValue(2) },
    task: {
      create: vi.fn().mockResolvedValue({ id: 5 }),
      findFirst: vi.fn().mockResolvedValue(ownedTask()),
      update: vi.fn().mockResolvedValue({ id: 5 }),
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(detailTask()),
    },
    taskSkill: { deleteMany: vi.fn(), createMany: vi.fn() },
    application: { updateMany: vi.fn() },
    $transaction: transaction,
  };
  transaction.mockImplementation((arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (db: unknown) => unknown)(prisma),
  );
  const service = new TasksService(prisma as never);
  return { service, prisma };
}

// Erreur "nom déjà pris" de Prisma
function duplicateError() {
  return new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: '6' });
}

// Création
describe('US-07 TasksService.create', () => {
  it('Given an offer of another delegator, When creating a task, Then the offer is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue(null);

    const result = service.create(1, 1, validDto as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a deadline in the past, When creating a task, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.create(1, 1, { ...validDto, deadline: PAST } as never);

    await expect(result).rejects.toThrow("L'échéance doit être dans le futur");
  });

  it('Given a maximum below the minimum, When creating a task, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.create(1, 1, { ...validDto, minBudget: 200, maxBudget: 100 } as never);

    await expect(result).rejects.toThrow('Le budget maximum doit être supérieur ou égal au minimum');
  });

  it('Given a minimum below the offer minimum, When creating a task, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.create(1, 1, { ...validDto, minBudget: 10 } as never);

    await expect(result).rejects.toThrow("Le budget minimum ne peut pas être inférieur à celui de l'offre (50)");
  });

  it('Given a maximum above the offer maximum, When creating a task, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.create(1, 1, { ...validDto, maxBudget: 900 } as never);

    await expect(result).rejects.toThrow("Le budget maximum ne peut pas dépasser celui de l'offre (500)");
  });

  it('Given an unknown or disabled skill, When creating a task, Then the request is rejected', async () => {
    const { service, prisma } = setup();
    prisma.skill.count.mockResolvedValue(1);

    const result = service.create(1, 1, validDto as never);

    await expect(result).rejects.toThrow('Compétence inconnue ou désactivée');
  });

  it('Given no skill, When creating a task, Then skills are not even checked', async () => {
    const { service, prisma } = setup();

    await service.create(1, 1, { name: 'T', description: 'd', deadline: FUTURE } as never);

    expect(prisma.skill.count).not.toHaveBeenCalled();
  });

  it('Given valid data, When creating a task, Then it is created with its required skills', async () => {
    const { service, prisma } = setup();

    await service.create(1, 1, validDto as never);

    expect(prisma.task.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          offerId: 1,
          name: 'Landing page',
          skills: { create: [{ skillId: 1 }, { skillId: 2 }] },
        }),
      }),
    );
  });

  it('Given no optional field, When creating a task, Then no budget is sent to the database', async () => {
    const { service, prisma } = setup();

    await service.create(1, 1, { name: 'T', description: 'd', deadline: FUTURE } as never);

    expect(prisma.task.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.not.objectContaining({ minBudget: expect.anything() }) }),
    );
  });

  it('Given a name already used in the offer, When creating a task, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.create.mockRejectedValue(duplicateError());

    const result = service.create(1, 1, validDto as never);

    await expect(result).rejects.toThrow(ConflictException);
  });

  it('Given an unknown database error, When creating a task, Then it is propagated', async () => {
    const { service, prisma } = setup();
    prisma.task.create.mockRejectedValue(new Error('db down'));

    const result = service.create(1, 1, validDto as never);

    await expect(result).rejects.toThrow('db down');
  });
});

// Modification
describe('US-07 TasksService.update', () => {
  it('Given a task of another delegator, When updating it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(null);

    const result = service.update(1, 5, { name: 'New' } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a published task, When updating it, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(ownedTask({ status: 'PUBLISHED' }));

    const result = service.update(1, 5, { name: 'New' } as never);

    await expect(result).rejects.toThrow('Seule une tâche en brouillon peut être modifiée');
  });

  it('Given a new maximum below the current minimum, When updating, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.update(1, 5, { maxBudget: 60 } as never);

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given a deadline in the past, When updating, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.update(1, 5, { deadline: PAST } as never);

    await expect(result).rejects.toThrow("L'échéance doit être dans le futur");
  });

  it('Given an unknown skill, When updating, Then the request is rejected', async () => {
    const { service, prisma } = setup();
    prisma.skill.count.mockResolvedValue(0);

    const result = service.update(1, 5, { skillIds: [99] } as never);

    await expect(result).rejects.toThrow('Compétence inconnue ou désactivée');
  });

  it('Given only a new name, When updating, Then only the name is sent to the database', async () => {
    const { service, prisma } = setup();

    await service.update(1, 5, { name: 'New' } as never);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { name: 'New' } });
  });

  it('Given a new deadline, When updating, Then it is converted to a date', async () => {
    const { service, prisma } = setup();

    await service.update(1, 5, { deadline: FUTURE } as never);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { deadline: new Date(FUTURE) } });
  });

  it('Given no skill list, When updating, Then the current skills are left alone', async () => {
    const { service, prisma } = setup();

    await service.update(1, 5, { name: 'New' } as never);

    expect(prisma.taskSkill.deleteMany).not.toHaveBeenCalled();
  });

  it('Given a skill list, When updating, Then the old skills are removed', async () => {
    const { service, prisma } = setup();

    await service.update(1, 5, { skillIds: [3, 4] } as never);

    expect(prisma.taskSkill.deleteMany).toHaveBeenCalledWith({ where: { taskId: 5 } });
  });

  it('Given a skill list, When updating, Then the new skills are created', async () => {
    const { service, prisma } = setup();

    await service.update(1, 5, { skillIds: [3, 4] } as never);

    expect(prisma.taskSkill.createMany).toHaveBeenCalledWith({
      data: [{ taskId: 5, skillId: 3 }, { taskId: 5, skillId: 4 }],
    });
  });

  it('Given a successful update, When it ends, Then the refreshed detail is returned', async () => {
    const { service } = setup();

    const result = await service.update(1, 5, { name: 'New' } as never);

    expect(result).toMatchObject({ id: 5, isOwner: true });
  });

  it('Given a name already used in the offer, When updating, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.$transaction.mockRejectedValue(duplicateError());

    const result = service.update(1, 5, { name: 'Taken' } as never);

    await expect(result).rejects.toThrow('Une tâche porte déjà ce nom dans cette offre');
  });
});

// Publication
describe('US-07 TasksService.publish', () => {
  it('Given a task of another delegator, When publishing it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(null);

    const result = service.publish(1, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given an already published task, When publishing it, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(ownedTask({ status: 'PUBLISHED' }));

    const result = service.publish(1, 5);

    await expect(result).rejects.toThrow('Seule une tâche en brouillon peut être publiée');
  });

  it('Given a task with nothing filled in, When publishing it, Then every missing item is listed', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(
      ownedTask({ minBudget: null, maxBudget: null, requiredLevel: null, skills: [] }),
    );

    const result = service.publish(1, 5);

    await expect(result).rejects.toThrow(
      'Tâche incomplète, il manque : budget minimum, budget maximum, niveau requis, au moins une compétence',
    );
  });

  it('Given a task whose deadline has passed, When publishing it, Then a future deadline is requested', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(ownedTask({ deadline: new Date(PAST) }));

    const result = service.publish(1, 5);

    await expect(result).rejects.toThrow('une échéance future');
  });

  it('Given a complete draft, When publishing it, Then its status becomes PUBLISHED', async () => {
    const { service, prisma } = setup();

    await service.publish(1, 5);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'PUBLISHED' } });
  });
});

// Annulation
describe('US-07 TasksService.cancel', () => {
  it('Given a task of another delegator, When cancelling it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(null);

    const result = service.cancel(1, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a task already in progress, When cancelling it, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(ownedTask({ status: 'IN_PROGRESS' }));

    const result = service.cancel(1, 5);

    await expect(result).rejects.toThrow('Cette tâche ne peut plus être annulée');
  });

  it('Given a task being selected, When cancelling it, Then its status becomes CANCELLED', async () => {
    const { service, prisma } = setup();
    prisma.task.findFirst.mockResolvedValue(ownedTask({ status: 'SELECTING' }));

    await service.cancel(1, 5);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'CANCELLED' } });
  });

  it('Given pending applications, When cancelling the task, Then they are refused with a reason', async () => {
    const { service, prisma } = setup();

    await service.cancel(1, 5);

    expect(prisma.application.updateMany).toHaveBeenCalledWith({
      where: { taskId: 5, status: { in: ['SENT', 'ACCEPTED'] } },
      data: { status: 'REFUSED', reasonForRejection: 'Tâche annulée', decisionDate: expect.any(Date) },
    });
  });
});

// Consultation d'une tâche
describe('US-08 TasksService.getDetail', () => {
  it('Given a task id, When reading it, Then stale selections are expired first', async () => {
    const { service, prisma } = setup();

    await service.getDetail(1, 5);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma, 5);
  });

  it('Given an unknown task, When reading it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(null);

    const result = service.getDetail(1, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a draft task of someone else, When reading it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(detailTask({ status: 'DRAFT' }));

    const result = service.getDetail(2, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a published task of someone else, When reading it, Then it is visible and not owned', async () => {
    const { service } = setup();

    const result = await service.getDetail(2, 5);

    expect(result.isOwner).toBe(false);
  });

  it('Given a draft task of the reader, When reading it, Then it is visible and owned', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(detailTask({ status: 'DRAFT' }));

    const result = await service.getDetail(1, 5);

    expect(result.isOwner).toBe(true);
  });

  it('Given three places and one accepted candidate, When reading it, Then two places are left', async () => {
    const { service } = setup();

    const result = await service.getDetail(1, 5);

    expect(result.placesLeft).toBe(2);
  });

  it('Given more accepted candidates than places, When reading it, Then places left never go below zero', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(detailTask({ placesCount: 1, _count: { applications: 3 } }));

    const result = await service.getDetail(1, 5);

    expect(result.placesLeft).toBe(0);
  });

  it('Given a task with its offer, When reading it, Then the offer is reduced to its public fields', async () => {
    const { service } = setup();

    const result = await service.getDetail(1, 5);

    expect(result.offer).toEqual({
      id: 1,
      name: 'Offer',
      delegator: { firstName: 'Ada', lastName: 'Doe', username: 'ada' },
    });
  });
});

// Liste publique
describe('US-08 TasksService.listPublic', () => {
  it('Given a list request, When listing, Then stale selections are expired first', async () => {
    const { service, prisma } = setup();

    await service.listPublic({} as never);

    expect(expireStaleSelections).toHaveBeenCalledWith(prisma);
  });

  it('Given no filter, When listing, Then only open tasks with a future deadline are requested', async () => {
    const { service, prisma } = setup();

    await service.listPublic({} as never);

    expect(prisma.task.count).toHaveBeenCalledWith({
      where: { status: { in: ['PUBLISHED', 'SELECTING'] }, deadline: { gt: expect.any(Date) } },
    });
  });

  it('Given every filter, When listing, Then they are all added to the search', async () => {
    const { service, prisma } = setup();

    await service.listPublic({ q: 'web', skillId: 3, level: 'SENIOR', minBudget: 100, maxBudget: 500 } as never);

    expect(prisma.task.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        OR: [
          { name: { contains: 'web', mode: 'insensitive' } },
          { description: { contains: 'web', mode: 'insensitive' } },
        ],
        skills: { some: { skillId: 3 } },
        requiredLevel: 'SENIOR',
        maxBudget: { gte: 100 },
        minBudget: { lte: 500 },
      }),
    });
  });

  it('Given the deadline sort, When listing, Then the nearest deadlines come first', async () => {
    const { service, prisma } = setup();

    await service.listPublic({ sort: 'deadline' } as never);

    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { deadline: 'asc' } }));
  });

  it('Given the budget sort, When listing, Then the highest budgets come first', async () => {
    const { service, prisma } = setup();

    await service.listPublic({ sort: 'budget' } as never);

    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { maxBudget: 'desc' } }));
  });

  it('Given no sort, When listing, Then the newest tasks come first', async () => {
    const { service, prisma } = setup();

    await service.listPublic({} as never);

    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { createdAt: 'desc' } }));
  });

  it('Given page 3, When listing, Then twenty tasks are skipped', async () => {
    const { service, prisma } = setup();

    await service.listPublic({ page: 3 } as never);

    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 10 }));
  });

  it('Given a task with accepted candidates, When listing, Then places left replace the internal counter', async () => {
    const { service, prisma } = setup();
    prisma.task.findMany.mockResolvedValue([{ id: 1, placesCount: 3, _count: { applications: 1 } }]);
    prisma.task.count.mockResolvedValue(1);

    const result = await service.listPublic({} as never);

    expect(result.data).toEqual([{ id: 1, placesCount: 3, placesLeft: 2 }]);
  });

  it('Given 25 open tasks, When listing, Then the meta announces three pages', async () => {
    const { service, prisma } = setup();
    prisma.task.count.mockResolvedValue(25);

    const result = await service.listPublic({} as never);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });
});

// Garde-fou de propriété
describe('US-07 TasksService.assertOwner', () => {
  it('Given the owner, When checking ownership, Then nothing is raised', () => {
    const { service } = setup();

    const result = () => service.assertOwner(1, 1);

    expect(result).not.toThrow();
  });

  it('Given another user, When checking ownership, Then access is forbidden', () => {
    const { service } = setup();

    const result = () => service.assertOwner(1, 2);

    expect(result).toThrow(ForbiddenException);
  });
});
