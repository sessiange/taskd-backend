// Outils de test de Vitest (vi sert à créer des faux objets)
import { beforeEach, describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
// Classe testée et fonction remplacée plus bas
import { TrackingService } from './tracking.service.js';
import { notify } from '../common/notify.js';

// Remplace les fichiers qui touchent à la base : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
vi.mock('../common/notify.js', () => ({ notify: vi.fn() }));

// Remet les compteurs d'appels à zéro avant chaque test
beforeEach(() => {
  vi.clearAllMocks();
});

// Tâche chargée par le service : délégueur 1 et un collaborateur confirmé 7
function loadedTask(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    name: 'Landing',
    status: 'ASSIGNED',
    offer: { delegatorId: 1 },
    applications: [{ collaboratorId: 7, agreedAmount: 5000 }],
    ...overrides,
  };
}

// Condition « candidature retenue et confirmée » utilisée dans les requêtes
const CONFIRMED = { status: 'ACCEPTED', employeeResponseDate: { not: null } };

// Crée un service neuf avec une fausse base de données
function setup() {
  const prisma = {
    task: {
      findUnique: vi.fn().mockResolvedValue(loadedTask()),
      update: vi.fn().mockResolvedValue({ id: 5 }),
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
    },
    payment: { updateMany: vi.fn() },
    $transaction: vi.fn(),
  };
  // Fausse transaction : une liste part en parallèle, une fonction reçoit la fausse base
  prisma.$transaction.mockImplementation((arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (db: unknown) => unknown)(prisma),
  );
  const service = new TrackingService(prisma as never);
  return { service, prisma };
}

// Ligne de suivi renvoyée par la base : deux collaborateurs confirmés (7 avec montant, 8 sans)
function trackedRow() {
  return {
    id: 5,
    name: 'Landing',
    deadline: new Date('2030-03-01T00:00:00.000Z'),
    status: 'IN_PROGRESS',
    progress: 30,
    disputeReason: null,
    offer: { name: 'Site vitrine', delegatorId: 1, delegator: { user: { firstName: 'Ada', lastName: 'Doe' } } },
    applications: [
      { collaboratorId: 7, agreedAmount: 5000, collaborator: { user: { firstName: 'Bob', lastName: 'Roe' } } },
      { collaboratorId: 8, agreedAmount: null, collaborator: { user: { firstName: 'Cy', lastName: 'Poe' } } },
    ],
  };
}

// Liste de suivi
describe('US-10 TrackingService.mine', () => {
  it('Given no status filter, When listing, Then only tracked statuses of my tasks are searched', async () => {
    const { service, prisma } = setup();

    await service.mine(1, {} as never);

    expect(prisma.task.count).toHaveBeenCalledWith({
      where: {
        status: { in: ['ASSIGNED', 'IN_PROGRESS', 'DELIVERED', 'VALIDATED', 'DISPUTED', 'CLOSED'] },
        OR: [{ offer: { delegatorId: 1 } }, { applications: { some: { collaboratorId: 1, ...CONFIRMED } } }],
      },
    });
  });

  it('Given a tracked status, When listing, Then only that status is searched', async () => {
    const { service, prisma } = setup();

    await service.mine(1, { status: 'DELIVERED' } as never);

    expect(prisma.task.count).toHaveBeenCalledWith({ where: expect.objectContaining({ status: 'DELIVERED' }) });
  });

  it('Given a status that is not tracked, When listing, Then the database is not queried', async () => {
    const { service, prisma } = setup();

    await service.mine(1, { status: 'DRAFT' } as never);

    expect(prisma.task.count).not.toHaveBeenCalled();
  });

  it('Given a status that is not tracked, When listing, Then an empty page is returned', async () => {
    const { service } = setup();

    const result = await service.mine(1, { status: 'DRAFT' } as never);

    expect(result).toEqual({ data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 } });
  });

  it('Given page 2, When listing, Then ten tasks are skipped and the earliest deadline comes first', async () => {
    const { service, prisma } = setup();

    await service.mine(1, { page: 2 } as never);

    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10, orderBy: { deadline: 'asc' } }),
    );
  });

  it('Given the delegator, When listing, Then the row shows collaborators and the total budget', async () => {
    const { service, prisma } = setup();
    prisma.task.findMany.mockResolvedValue([trackedRow()]);

    const result = await service.mine(1, {} as never);

    expect(result.data[0]).toEqual({
      id: 5,
      taskTitle: 'Landing',
      offerTitle: 'Site vitrine',
      myRole: 'DELEGATOR',
      counterpartIds: [7, 8],
      counterpartName: 'Bob Roe, Cy Poe',
      budget: 5000,
      deadline: new Date('2030-03-01T00:00:00.000Z'),
      status: 'IN_PROGRESS',
      progress: 30,
      disputeReason: null,
    });
  });

  it('Given a collaborator, When listing, Then the row shows the delegator and my own amount', async () => {
    const { service, prisma } = setup();
    prisma.task.findMany.mockResolvedValue([trackedRow()]);

    const result = await service.mine(7, {} as never);

    expect(result.data[0]).toMatchObject({
      myRole: 'COLLABORATOR',
      counterpartIds: [1],
      counterpartName: 'Ada Doe',
      budget: 5000,
    });
  });

  it('Given a collaborator without agreed amount, When listing, Then the budget is zero', async () => {
    const { service, prisma } = setup();
    prisma.task.findMany.mockResolvedValue([trackedRow()]);

    const result = await service.mine(8, {} as never);

    expect(result.data[0]?.budget).toBe(0);
  });

  it('Given a user absent from the confirmed list, When listing, Then the budget is zero', async () => {
    const { service, prisma } = setup();
    prisma.task.findMany.mockResolvedValue([trackedRow()]);

    const result = await service.mine(99, {} as never);

    expect(result.data[0]?.budget).toBe(0);
  });

  it('Given 25 tracked tasks, When listing, Then the meta announces three pages', async () => {
    const { service, prisma } = setup();
    prisma.task.count.mockResolvedValue(25);

    const result = await service.mine(1, {} as never);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });
});

// Démarrer le travail
describe('US-10 TrackingService.start', () => {
  it('Given an unknown task, When starting, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(null);

    const result = service.start(7, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a user who is not a confirmed collaborator, When starting, Then access is forbidden', async () => {
    const { service } = setup();

    const result = service.start(99, 5);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a task already in progress, When starting, Then a conflict names the status', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    const result = service.start(7, 5);

    await expect(result).rejects.toThrow('Impossible de démarrer : la tâche est au statut IN_PROGRESS');
  });

  it('Given an assigned task, When starting, Then it moves to in progress with a start date', async () => {
    const { service, prisma } = setup();

    await service.start(7, 5);

    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { status: 'IN_PROGRESS', startedAt: expect.any(Date) },
    });
  });

  it('Given an assigned task, When starting, Then the delegator is notified', async () => {
    const { service, prisma } = setup();

    await service.start(7, 5);

    expect(notify).toHaveBeenCalledWith(prisma, 1, 'TASK_STARTED', 'Le travail a démarré sur « Landing »', '/tracking');
  });

  it('Given an assigned task, When starting, Then the updated task is returned', async () => {
    const { service } = setup();

    const result = await service.start(7, 5);

    expect(result).toEqual({ id: 5 });
  });
});

// Mettre à jour l'avancement
describe('US-10 TrackingService.setProgress', () => {
  it('Given a task not in progress, When updating progress, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.setProgress(7, 5, 40);

    await expect(result).rejects.toThrow("Impossible de modifier l'avancement");
  });

  it('Given a stranger, When updating progress, Then access is forbidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    const result = service.setProgress(99, 5, 40);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a task in progress, When updating progress, Then the new value is saved', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    await service.setProgress(7, 5, 40);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { progress: 40 } });
  });
});

// Livrer
describe('US-10 TrackingService.deliver', () => {
  it('Given a task not in progress, When delivering, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.deliver(7, 5);

    await expect(result).rejects.toThrow('Impossible de livrer');
  });

  it('Given a stranger, When delivering, Then access is forbidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    const result = service.deliver(99, 5);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a task in progress, When delivering, Then it is delivered at one hundred percent', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    await service.deliver(7, 5);

    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { status: 'DELIVERED', progress: 100, deliveredAt: expect.any(Date) },
    });
  });

  it('Given a task in progress, When delivering, Then the delegator is asked to validate', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    await service.deliver(7, 5);

    expect(notify).toHaveBeenCalledWith(prisma, 1, 'TASK_DELIVERED', '« Landing » a été livrée, à vous de valider', '/tracking');
  });

  it('Given a task in progress, When delivering, Then the updated task is returned', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    const result = await service.deliver(7, 5);

    expect(result).toEqual({ id: 5 });
  });
});

// Valider la livraison
describe('US-10 TrackingService.validate', () => {
  it('Given a user who is not the delegator, When validating, Then access is forbidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DELIVERED' }));

    const result = service.validate(99, 5);

    await expect(result).rejects.toThrow('Réservé au délégueur de cette tâche');
  });

  it('Given a task not delivered, When validating, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.validate(1, 5);

    await expect(result).rejects.toThrow('Impossible de valider');
  });

  it('Given a delivered task, When validating, Then it becomes validated with a date', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DELIVERED' }));

    await service.validate(1, 5);

    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { status: 'VALIDATED', validatedAt: expect.any(Date) },
    });
  });

  it('Given a delivered task, When validating, Then the escrow payment is released', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DELIVERED' }));

    await service.validate(1, 5);

    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { taskId: 5, status: 'ESCROW' },
      data: { status: 'PAID', paidAt: expect.any(Date) },
    });
  });

  it('Given two collaborators, When validating, Then each one is notified', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(
      loadedTask({ status: 'DELIVERED', applications: [{ collaboratorId: 7 }, { collaboratorId: 8 }] }),
    );

    await service.validate(1, 5);

    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('Given a delivered task, When validating, Then the collaborator is told the payment is released', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DELIVERED' }));

    await service.validate(1, 5);

    expect(notify).toHaveBeenCalledWith(
      prisma, 7, 'TASK_VALIDATED', 'Votre livraison de « Landing » est validée, paiement libéré', '/payments',
    );
  });

  it('Given a delivered task, When validating, Then the validated task is returned', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DELIVERED' }));

    const result = await service.validate(1, 5);

    expect(result).toEqual({ id: 5 });
  });
});

// Clôturer
describe('US-10 TrackingService.close', () => {
  it('Given a user who is not the delegator, When closing, Then access is forbidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'VALIDATED' }));

    const result = service.close(7, 5);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a task not validated, When closing, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.close(1, 5);

    await expect(result).rejects.toThrow(ConflictException);
  });

  it('Given a validated task, When closing, Then it becomes closed', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'VALIDATED' }));

    await service.close(1, 5);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'CLOSED' } });
  });
});

// Ouvrir un litige
describe('US-10 TrackingService.dispute', () => {
  it('Given a stranger, When opening a dispute, Then access is forbidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    const result = service.dispute(99, 5, { reason: 'Late' } as never);

    await expect(result).rejects.toThrow('Vous ne participez pas à cette tâche');
  });

  it('Given a task not started, When opening a dispute, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.dispute(1, 5, { reason: 'Late' } as never);

    await expect(result).rejects.toThrow('Impossible de ouvrir un litige');
  });

  it('Given a delivered task, When opening a dispute, Then it is accepted', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DELIVERED' }));

    await service.dispute(1, 5, { reason: 'Late' } as never);

    expect(prisma.task.update).toHaveBeenCalledTimes(1);
  });

  it('Given a task in progress, When opening a dispute, Then the reason is saved with the new status', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    await service.dispute(1, 5, { reason: 'Late' } as never);

    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { status: 'DISPUTED', disputeReason: 'Late' },
    });
  });

  it('Given a dispute opened by the delegator, When it is saved, Then each collaborator is notified', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(
      loadedTask({ status: 'IN_PROGRESS', applications: [{ collaboratorId: 7 }, { collaboratorId: 8 }] }),
    );

    await service.dispute(1, 5, { reason: 'Late' } as never);

    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('Given a dispute opened by a collaborator, When it is saved, Then the delegator is notified', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    await service.dispute(7, 5, { reason: 'Late' } as never);

    expect(notify).toHaveBeenCalledWith(prisma, 1, 'TASK_DISPUTED', 'Un litige est ouvert sur « Landing »', '/tracking');
  });

  it('Given a dispute, When it is saved, Then the updated task is returned', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'IN_PROGRESS' }));

    const result = await service.dispute(1, 5, { reason: 'Late' } as never);

    expect(result).toEqual({ id: 5 });
  });
});

// Trancher un litige (administrateur)
describe('US-10 TrackingService.resolve', () => {
  it('Given a task not in dispute, When resolving, Then a conflict is raised', async () => {
    const { service } = setup();

    const result = service.resolve(5, { decision: 'FAVOR_COLLABORATOR' } as never);

    await expect(result).rejects.toThrow('Impossible de résoudre le litige');
  });

  it('Given a decision for the collaborator, When resolving, Then the task is validated', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'FAVOR_COLLABORATOR' } as never);

    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { status: 'VALIDATED', validatedAt: expect.any(Date) },
    });
  });

  it('Given a decision for the collaborator, When resolving, Then the escrow payment is released', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'FAVOR_COLLABORATOR' } as never);

    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { taskId: 5, status: 'ESCROW' },
      data: { status: 'PAID', paidAt: expect.any(Date) },
    });
  });

  it('Given a decision for the delegator, When resolving, Then the task is cancelled', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'FAVOR_DELEGATOR' } as never);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'CANCELLED' } });
  });

  it('Given a decision for the delegator, When resolving, Then the escrow payment is not paid out', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'FAVOR_DELEGATOR' } as never);

    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { taskId: 5, status: 'ESCROW' },
      data: { status: 'PENDING' },
    });
  });

  it('Given any other decision, When resolving, Then work resumes', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'RESUME_WORK' } as never);

    expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'IN_PROGRESS' } });
  });

  it('Given work resuming, When resolving, Then payments are left untouched', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'RESUME_WORK' } as never);

    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it('Given a resolution, When it is saved, Then the delegator and the collaborators are notified', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'RESUME_WORK' } as never);

    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('Given a resolution without note, When it is saved, Then the message has no note', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'RESUME_WORK' } as never);

    expect(notify).toHaveBeenCalledWith(prisma, 1, 'DISPUTE_RESOLVED', 'Litige clos sur « Landing » : le travail reprend.', '/tracking');
  });

  it('Given a resolution with a note, When it is saved, Then the note is added to the message', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    await service.resolve(5, { decision: 'RESUME_WORK', note: 'Be kind' } as never);

    expect(notify).toHaveBeenCalledWith(
      prisma,
      1,
      'DISPUTE_RESOLVED',
      "Litige clos sur « Landing » : le travail reprend. Note de l'administrateur : Be kind",
      '/tracking',
    );
  });

  it('Given a resolution, When it is saved, Then the updated task is returned', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(loadedTask({ status: 'DISPUTED' }));

    const result = await service.resolve(5, { decision: 'RESUME_WORK' } as never);

    expect(result).toEqual({ id: 5 });
  });
});
