// Active les métadonnées nécessaires aux décorateurs de pagination
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Convertit un objet simple en instance de classe et valide les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
// Éléments testés
import { ListPaymentsDto, PaymentsService } from './payments.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Dates fixes pour comparer la date affichée
const CREATED = new Date('2030-01-01T00:00:00.000Z');
const PAID_AT = new Date('2030-02-01T00:00:00.000Z');

// Paiement fictif : l'utilisateur 1 paie l'utilisateur 2
function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    reference: 'PAY-1',
    task: { id: 5, name: 'Landing' },
    delegatorId: 1,
    collaboratorId: 2,
    delegator: { firstName: 'Ada', lastName: 'Doe' },
    collaborator: { firstName: 'Bob', lastName: 'Roe' },
    amount: 5000,
    currency: 'XOF',
    paidAt: null,
    createdAt: CREATED,
    status: 'ESCROW',
    ...overrides,
  };
}

// Crée un service neuf avec une fausse base de données
function setup() {
  const prisma = {
    payment: {
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      groupBy: vi.fn().mockResolvedValue([]),
    },
    // Exécute en parallèle les opérations d'une transaction
    $transaction: vi.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  };
  const service = new PaymentsService(prisma as never);
  return { service, prisma };
}

// Paramètres de la liste
describe('US-13 ListPaymentsDto', () => {
  it('Given a known status, When validating the query, Then there is no error', async () => {
    const dto = plainToInstance(ListPaymentsDto, { status: 'ESCROW' });

    const result = await validate(dto);

    expect(result).toHaveLength(0);
  });

  it('Given an unknown status, When validating the query, Then it is rejected', async () => {
    const dto = plainToInstance(ListPaymentsDto, { status: 'NOPE' });

    const result = await validate(dto);

    expect(result).toHaveLength(1);
  });

  it('Given no status, When validating the query, Then there is no error', async () => {
    const dto = plainToInstance(ListPaymentsDto, {});

    const result = await validate(dto);

    expect(result).toHaveLength(0);
  });

  it('Given the text "2" as page, When converting the query, Then the page is the number 2', () => {
    const query = { page: '2' };

    const result = plainToInstance(ListPaymentsDto, query);

    expect(result.page).toBe(2);
  });
});

// Mes paiements
describe('US-13 PaymentsService.mine', () => {
  it('Given a user, When listing payments, Then payer and beneficiary payments are both counted', async () => {
    const { service, prisma } = setup();

    await service.mine(1, {} as never);

    expect(prisma.payment.count).toHaveBeenCalledWith({
      where: { OR: [{ delegatorId: 1 }, { collaboratorId: 1 }] },
    });
  });

  it('Given a status filter, When listing payments, Then it is added to the search', async () => {
    const { service, prisma } = setup();

    await service.mine(1, { status: 'ESCROW' } as never);

    expect(prisma.payment.count).toHaveBeenCalledWith({
      where: { OR: [{ delegatorId: 1 }, { collaboratorId: 1 }], status: 'ESCROW' },
    });
  });

  it('Given a status filter, When listing payments, Then the totals still cover every status', async () => {
    const { service, prisma } = setup();

    await service.mine(1, { status: 'ESCROW' } as never);

    expect(prisma.payment.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { OR: [{ delegatorId: 1 }, { collaboratorId: 1 }] } }),
    );
  });

  it('Given page 2, When listing payments, Then ten payments are skipped', async () => {
    const { service, prisma } = setup();

    await service.mine(1, { page: 2 } as never);

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('Given a payment made by the user, When listing payments, Then it is an outgoing one with the beneficiary name', async () => {
    const { service, prisma } = setup();
    prisma.payment.findMany.mockResolvedValue([payment()]);

    const result = await service.mine(1, {} as never);

    expect(result.data[0]).toMatchObject({ direction: 'OUT', counterpart: 'Bob Roe' });
  });

  it('Given a payment received by the user, When listing payments, Then it is an incoming one with the payer name', async () => {
    const { service, prisma } = setup();
    prisma.payment.findMany.mockResolvedValue([payment()]);

    const result = await service.mine(2, {} as never);

    expect(result.data[0]).toMatchObject({ direction: 'IN', counterpart: 'Ada Doe' });
  });

  it('Given an unpaid payment, When listing payments, Then the date is the creation date', async () => {
    const { service, prisma } = setup();
    prisma.payment.findMany.mockResolvedValue([payment()]);

    const result = await service.mine(1, {} as never);

    expect(result.data[0]?.date).toEqual(CREATED);
  });

  it('Given a paid payment, When listing payments, Then the date is the payment date', async () => {
    const { service, prisma } = setup();
    prisma.payment.findMany.mockResolvedValue([payment({ paidAt: PAID_AT, status: 'PAID' })]);

    const result = await service.mine(1, {} as never);

    expect(result.data[0]?.date).toEqual(PAID_AT);
  });

  it('Given a payment, When listing payments, Then it is shaped like the history screen', async () => {
    const { service, prisma } = setup();
    prisma.payment.findMany.mockResolvedValue([payment()]);

    const result = await service.mine(1, {} as never);

    expect(result.data[0]).toEqual({
      id: 1,
      reference: 'PAY-1',
      label: 'Landing',
      taskId: 5,
      counterpart: 'Bob Roe',
      direction: 'OUT',
      amount: 5000,
      currency: 'XOF',
      date: CREATED,
      status: 'ESCROW',
    });
  });

  it('Given totals by status, When listing payments, Then the summary maps each status to its sum', async () => {
    const { service, prisma } = setup();
    prisma.payment.groupBy.mockResolvedValue([
      { status: 'ESCROW', _sum: { amount: 50000 } },
      { status: 'PAID', _sum: { amount: 120000 } },
    ]);

    const result = await service.mine(1, {} as never);

    expect(result.summary).toEqual({ ESCROW: 50000, PAID: 120000 });
  });

  it('Given a status whose sum is empty, When listing payments, Then its total is zero', async () => {
    const { service, prisma } = setup();
    prisma.payment.groupBy.mockResolvedValue([{ status: 'ESCROW', _sum: { amount: null } }]);

    const result = await service.mine(1, {} as never);

    expect(result.summary).toEqual({ ESCROW: 0 });
  });

  it('Given a status without sum object, When listing payments, Then its total is zero', async () => {
    const { service, prisma } = setup();
    prisma.payment.groupBy.mockResolvedValue([{ status: 'ESCROW', _sum: null }]);

    const result = await service.mine(1, {} as never);

    expect(result.summary).toEqual({ ESCROW: 0 });
  });

  it('Given 25 payments, When listing them, Then the meta announces three pages', async () => {
    const { service, prisma } = setup();
    prisma.payment.count.mockResolvedValue(25);

    const result = await service.mine(1, {} as never);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });
});
