// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Classe testée
import { NotificationsService } from './notifications.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Crée un service neuf avec une fausse base de données
function setup() {
  const prisma = {
    notification: {
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    // Exécute en parallèle les opérations d'une transaction
    $transaction: vi.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  };
  const service = new NotificationsService(prisma as never);
  return { service, prisma };
}

// Liste des notifications
describe('US-14 NotificationsService.list', () => {
  it('Given all notifications wanted, When listing, Then only the user is filtered', async () => {
    const { service, prisma } = setup();

    await service.list(1, {}, false);

    expect(prisma.notification.count).toHaveBeenCalledWith({ where: { userId: 1 } });
  });

  it('Given unread only, When listing, Then unread notifications are filtered', async () => {
    const { service, prisma } = setup();

    await service.list(1, {}, true);

    expect(prisma.notification.count).toHaveBeenCalledWith({ where: { userId: 1, isRead: false } });
  });

  it('Given no page, When listing, Then the first page is read newest first', async () => {
    const { service, prisma } = setup();

    await service.list(1, {}, false);

    expect(prisma.notification.findMany).toHaveBeenCalledWith({
      where: { userId: 1 },
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 10,
    });
  });

  it('Given page 3, When listing, Then twenty notifications are skipped', async () => {
    const { service, prisma } = setup();

    await service.list(1, { page: 3 }, false);

    expect(prisma.notification.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 10 }));
  });

  it('Given 25 notifications, When listing, Then the meta announces three pages', async () => {
    const { service, prisma } = setup();
    prisma.notification.count.mockResolvedValue(25);

    const result = await service.list(1, {}, false);

    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
  });

  it('Given a page of notifications, When listing, Then the rows are returned as data', async () => {
    const { service, prisma } = setup();
    prisma.notification.findMany.mockResolvedValue([{ id: 1 }, { id: 2 }]);

    const result = await service.list(1, {}, false);

    expect(result.data).toEqual([{ id: 1 }, { id: 2 }]);
  });
});

// Pastille du nombre de non lues
describe('US-14 NotificationsService.unreadCount', () => {
  it('Given unread notifications, When counting, Then the count is wrapped in an object', async () => {
    const { service, prisma } = setup();
    prisma.notification.count.mockResolvedValue(4);

    const result = await service.unreadCount(1);

    expect(result).toEqual({ count: 4 });
  });

  it('Given a user, When counting, Then only their unread notifications are counted', async () => {
    const { service, prisma } = setup();

    await service.unreadCount(1);

    expect(prisma.notification.count).toHaveBeenCalledWith({ where: { userId: 1, isRead: false } });
  });
});

// Marquer comme lue
describe('US-14 NotificationsService.markRead', () => {
  it('Given a notification, When marking it read, Then the owner is part of the filter', async () => {
    const { service, prisma } = setup();

    await service.markRead(1, 9);

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 9, userId: 1 },
      data: { isRead: true },
    });
  });

  it('Given a notification of someone else, When marking it read, Then nothing is thrown', async () => {
    const { service, prisma } = setup();
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });

    const result = service.markRead(1, 9);

    await expect(result).resolves.toBeUndefined();
  });
});

// Tout marquer comme lu
describe('US-14 NotificationsService.markAllRead', () => {
  it('Given unread notifications, When marking all read, Then every unread one of the user is updated', async () => {
    const { service, prisma } = setup();

    await service.markAllRead(1);

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: 1, isRead: false },
      data: { isRead: true },
    });
  });
});
