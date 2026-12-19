// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { BadRequestException, NotFoundException } from '@nestjs/common';
// Classe testée
import { OffersService } from './offers.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Dates fixes (toutes dans le futur) pour comparer les échéances
const EARLY = new Date('2029-01-01T00:00:00.000Z');
const SOON = new Date('2030-01-01T00:00:00.000Z');
const LATER = new Date('2030-06-01T00:00:00.000Z');

// Crée un service neuf avec une fausse base de données
function setup() {
  const prisma = {
    offer: {
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn(),
      update: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    review: { aggregate: vi.fn() },
    // Exécute en parallèle les opérations d'une transaction
    $transaction: vi.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  };
  const service = new OffersService(prisma as never);
  return { service, prisma };
}

// Fabrique une tâche fictive : son statut, son échéance et les noms de ses compétences
function task(status: string, deadline: Date = LATER, skills: string[] = []) {
  return { status, deadline, skills: skills.map((name) => ({ skill: { name } })) };
}

// Fabrique une offre fictive avec ses tâches
function offerWith(id: number, tasks: ReturnType<typeof task>[]) {
  return { id, name: `Offer ${id}`, tasks };
}

// Fabrique une offre publique fictive (côté collaborateur)
function publicOffer(tasks: { deadline: Date; skills: string[] }[]) {
  return {
    id: 1,
    name: 'Website',
    description: 'A website',
    minBudget: 10,
    maxBudget: 20,
    currency: 'XOF',
    createdAt: SOON,
    delegator: { user: { firstName: 'Ada', lastName: 'Doe' } },
    tasks: tasks.map((t) => ({ deadline: t.deadline, skills: t.skills.map((name) => ({ skill: { name } })) })),
  };
}

// Création d'une offre
describe('US-06 OffersService.create', () => {
  it('Given a maximum budget below the minimum, When creating an offer, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.create(1, { name: 'Offer', minBudget: 100, maxBudget: 50 } as never);

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given valid data, When creating an offer, Then it is returned as a draft without tasks', async () => {
    const { service, prisma } = setup();
    prisma.offer.create.mockResolvedValue({ id: 1, name: 'Offer' });

    const result = await service.create(1, { name: 'Offer', minBudget: 10, maxBudget: 50 } as never);

    expect(result).toEqual({ id: 1, name: 'Offer', status: 'DRAFT', tasksCount: 0 });
  });

  it('Given no description, When creating an offer, Then the description is not sent to the database', async () => {
    const { service, prisma } = setup();

    await service.create(1, { name: 'Offer', minBudget: 10, maxBudget: 50 } as never);

    expect(prisma.offer.create).toHaveBeenCalledWith({
      data: { delegatorId: 1, name: 'Offer', minBudget: 10, maxBudget: 50 },
    });
  });

  it('Given a description, When creating an offer, Then it is stored with the offer', async () => {
    const { service, prisma } = setup();

    await service.create(1, { name: 'Offer', minBudget: 10, maxBudget: 50, description: 'Text' } as never);

    expect(prisma.offer.create).toHaveBeenCalledWith({
      data: { delegatorId: 1, name: 'Offer', minBudget: 10, maxBudget: 50, description: 'Text' },
    });
  });
});

// Liste des offres du délégueur
describe('US-06 OffersService.list', () => {
  it('Given an offer with a published and a draft task, When listing, Then status and counters are computed', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([offerWith(1, [task('PUBLISHED'), task('DRAFT')])]);

    const result = await service.list(1, {} as never);

    expect(result.data[0]).toMatchObject({ status: 'OPEN', tasksCount: 2, availableTasksCount: 1 });
  });

  it('Given cancelled and active tasks, When listing, Then the deadline is the nearest of the active ones', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([
      offerWith(1, [task('CANCELLED', EARLY), task('PUBLISHED', LATER), task('PUBLISHED', SOON)]),
    ]);

    const result = await service.list(1, {} as never);

    expect(result.data[0]?.deadline).toEqual(SOON);
  });

  it('Given an offer without tasks, When listing, Then its deadline is null', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([offerWith(1, [])]);

    const result = await service.list(1, {} as never);

    expect(result.data[0]?.deadline).toBeNull();
  });

  it('Given tasks sharing a skill, When listing, Then skills appear once', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([
      offerWith(1, [task('PUBLISHED', LATER, ['JS']), task('PUBLISHED', LATER, ['JS', 'TS'])]),
    ]);

    const result = await service.list(1, {} as never);

    expect(result.data[0]?.skills).toEqual(['JS', 'TS']);
  });

  it('Given a status filter, When listing, Then only offers with that derived status are kept', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([offerWith(1, [task('PUBLISHED')]), offerWith(2, [task('DRAFT')])]);

    const result = await service.list(1, { status: 'DRAFT' } as never);

    expect(result.data.map((o) => o.id)).toEqual([2]);
  });

  it('Given six offers, When asking for page 2, Then the sixth one is returned', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([1, 2, 3, 4, 5, 6].map((id) => offerWith(id, [])));

    const result = await service.list(1, { page: 2 } as never);

    expect(result.data.map((o) => o.id)).toEqual([6]);
  });

  it('Given six offers, When listing the first page, Then the meta announces two pages', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([1, 2, 3, 4, 5, 6].map((id) => offerWith(id, [])));

    const result = await service.list(1, {} as never);

    expect(result.meta).toEqual({ page: 1, pageSize: 5, total: 6, totalPages: 2 });
  });

  it('Given no filter, When listing, Then only the offers of the delegator are requested', async () => {
    const { service, prisma } = setup();

    await service.list(1, {} as never);

    expect(prisma.offer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { delegatorId: 1 }, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('Given a search text, When listing, Then the name is searched without case', async () => {
    const { service, prisma } = setup();

    await service.list(1, { q: 'web' } as never);

    expect(prisma.offer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { delegatorId: 1, name: { contains: 'web', mode: 'insensitive' } } }),
    );
  });

  it('Given the oldest sort, When listing, Then offers are ordered by ascending creation date', async () => {
    const { service, prisma } = setup();

    await service.list(1, { sort: 'oldest' } as never);

    expect(prisma.offer.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { createdAt: 'asc' } }));
  });

  it('Given the name sort, When listing, Then offers are ordered by name', async () => {
    const { service, prisma } = setup();

    await service.list(1, { sort: 'name' } as never);

    expect(prisma.offer.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { name: 'asc' } }));
  });
});

// Détail d'une offre du délégueur
describe('US-06 OffersService.getOne', () => {
  it('Given an offer of another delegator, When reading it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue(null);

    const result = service.getOne(1, 9);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given an offer with a published task, When reading it, Then its derived status is open', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue({ id: 9, tasks: [{ status: 'PUBLISHED' }] });

    const result = await service.getOne(1, 9);

    expect(result.status).toBe('OPEN');
  });

  it('Given an offer id and a user, When reading it, Then the search is restricted to the owner', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue({ id: 9, tasks: [] });

    await service.getOne(1, 9);

    expect(prisma.offer.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 9, delegatorId: 1 } }),
    );
  });
});

// Modification d'une offre
describe('US-06 OffersService.update', () => {
  it('Given an offer of another delegator, When updating it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue(null);

    const result = service.update(1, 3, { name: 'New' } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a new maximum below the current minimum, When updating, Then the request is rejected', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue({ id: 3, minBudget: 100, maxBudget: 200 });

    const result = service.update(1, 3, { maxBudget: 50 } as never);

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given a new minimum above the current maximum, When updating, Then the request is rejected', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue({ id: 3, minBudget: 100, maxBudget: 200 });

    const result = service.update(1, 3, { minBudget: 300 } as never);

    await expect(result).rejects.toThrow('Le budget maximum doit être supérieur ou égal au minimum');
  });

  it('Given only a new name, When updating, Then only the name is sent to the database', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue({ id: 3, minBudget: 100, maxBudget: 200 });

    await service.update(1, 3, { name: 'New' } as never);

    expect(prisma.offer.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { name: 'New' } });
  });
});

// Liste publique (côté collaborateur)
describe('US-07 OffersService.listPublic', () => {
  it('Given an offer with two open tasks, When listing, Then the public summary is built', async () => {
    const { service, prisma } = setup();
    prisma.offer.findMany.mockResolvedValue([
      publicOffer([
        { deadline: LATER, skills: ['JS'] },
        { deadline: SOON, skills: ['JS', 'TS'] },
      ]),
    ]);

    const result = await service.listPublic({} as never);

    expect(result.data[0]).toEqual({
      id: 1,
      name: 'Website',
      description: 'A website',
      minBudget: 10,
      maxBudget: 20,
      currency: 'XOF',
      createdAt: SOON,
      deadline: SOON,
      availableTasksCount: 2,
      delegatorName: 'Ada Doe',
      skills: ['JS', 'TS'],
    });
  });

  it('Given 25 matching offers, When listing, Then the meta announces three pages', async () => {
    const { service, prisma } = setup();
    prisma.offer.count.mockResolvedValue(25);

    const result = await service.listPublic({} as never);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });

  it('Given page 3, When listing, Then twenty offers are skipped', async () => {
    const { service, prisma } = setup();

    await service.listPublic({ page: 3 } as never);

    expect(prisma.offer.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 10 }));
  });

  it('Given a search text, When listing, Then name and description are searched', async () => {
    const { service, prisma } = setup();
    prisma.offer.count.mockResolvedValue(0);

    await service.listPublic({ q: 'web' } as never);

    expect(prisma.offer.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        OR: [
          { name: { contains: 'web', mode: 'insensitive' } },
          { description: { contains: 'web', mode: 'insensitive' } },
        ],
      }),
    });
  });

  it('Given a skill filter, When listing, Then only offers with an open task needing it are requested', async () => {
    const { service, prisma } = setup();

    await service.listPublic({ skillId: 4 } as never);

    expect(prisma.offer.count).toHaveBeenCalledWith({
      where: { tasks: { some: expect.objectContaining({ skills: { some: { skillId: 4 } } }) } },
    });
  });

  it('Given the budget sort, When listing, Then offers are ordered by decreasing maximum budget', async () => {
    const { service, prisma } = setup();

    await service.listPublic({ sort: 'budget' } as never);

    expect(prisma.offer.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { maxBudget: 'desc' } }));
  });

  it('Given no sort, When listing, Then the newest offers come first', async () => {
    const { service, prisma } = setup();

    await service.listPublic({} as never);

    expect(prisma.offer.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { createdAt: 'desc' } }));
  });
});

// Détail public d'une offre
describe('US-07 OffersService.getPublic', () => {
  // Offre publique fictive avec deux tâches ouvertes
  const found = {
    id: 1,
    name: 'Website',
    delegator: { userId: 2, user: { id: 2, firstName: 'Ada', lastName: 'Doe', username: 'ada' } },
    tasks: [
      { id: 1, placesCount: 3, quiz: { id: 9 }, _count: { applications: 1 } },
      { id: 2, placesCount: 1, quiz: null, _count: { applications: 5 } },
    ],
  };

  it('Given an offer without open task, When reading it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue(null);

    const result = service.getPublic(1);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given reviews of the delegator, When reading the offer, Then the average rating and count are added', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue(found);
    prisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4.5 }, _count: 2 });

    const result = await service.getPublic(1);

    expect(result.delegator).toEqual({
      id: 2, firstName: 'Ada', lastName: 'Doe', username: 'ada', rating: 4.5, reviewsCount: 2,
    });
  });

  it('Given the delegator, When reading the offer, Then the reviews are searched for that user', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue(found);
    prisma.review.aggregate.mockResolvedValue({ _avg: { rating: null }, _count: 0 });

    await service.getPublic(1);

    expect(prisma.review.aggregate).toHaveBeenCalledWith({
      where: { targetId: 2 },
      _avg: { rating: true },
      _count: true,
    });
  });

  it('Given tasks with accepted candidates, When reading the offer, Then places left and quiz flag are computed', async () => {
    const { service, prisma } = setup();
    prisma.offer.findFirst.mockResolvedValue(found);
    prisma.review.aggregate.mockResolvedValue({ _avg: { rating: null }, _count: 0 });

    const result = await service.getPublic(1);

    expect(result.tasks).toEqual([
      { id: 1, placesCount: 3, hasQuiz: true, placesLeft: 2 },
      { id: 2, placesCount: 1, hasQuiz: false, placesLeft: 0 },
    ]);
  });
});
