// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { BadRequestException, NotFoundException } from '@nestjs/common';
// Classe testée
import { MessagesService } from './messages.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Dates fixes (du plus ancien au plus récent)
const T1 = new Date('2030-01-01T10:00:00.000Z');
const T2 = new Date('2030-01-02T10:00:00.000Z');
const T3 = new Date('2030-01-03T10:00:00.000Z');
const T4 = new Date('2030-01-04T10:00:00.000Z');

// Crée un service neuf avec une fausse base de données
function setup() {
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue({ id: 2 }), findMany: vi.fn().mockResolvedValue([]) },
    message: {
      create: vi.fn().mockResolvedValue({ id: 50 }),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    // Exécute en parallèle les opérations d'une transaction
    $transaction: vi.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  };
  const service = new MessagesService(prisma as never);
  return { service, prisma };
}

// Messages vus par l'utilisateur 1, du plus récent au plus ancien comme les renvoie la base
function inbox() {
  return [
    { id: 4, senderId: 3, receiverId: 1, readAt: null, createdAt: T4 }, // non lu venant de 3
    { id: 3, senderId: 2, receiverId: 1, readAt: null, createdAt: T3 }, // non lu venant de 2
    { id: 2, senderId: 1, receiverId: 2, readAt: null, createdAt: T2 }, // envoyé par moi
    { id: 1, senderId: 2, receiverId: 1, readAt: T1, createdAt: T1 }, // déjà lu
  ];
}

// Envoi d'un message
describe('US-11 MessagesService.send', () => {
  it('Given the sender as receiver, When sending, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.send(1, { receiverId: 1, content: 'Hi' } as never);

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given an unknown receiver, When sending, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue(null);

    const result = service.send(1, { receiverId: 2, content: 'Hi' } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a message without task, When sending, Then the task is not sent to the database', async () => {
    const { service, prisma } = setup();

    await service.send(1, { receiverId: 2, content: 'Hi' } as never);

    expect(prisma.message.create).toHaveBeenCalledWith({ data: { senderId: 1, receiverId: 2, content: 'Hi' } });
  });

  it('Given a message about a task, When sending, Then the task is linked', async () => {
    const { service, prisma } = setup();

    await service.send(1, { receiverId: 2, content: 'Hi', taskId: 5 } as never);

    expect(prisma.message.create).toHaveBeenCalledWith({
      data: { senderId: 1, receiverId: 2, content: 'Hi', taskId: 5 },
    });
  });

  it('Given a valid message, When sending, Then the created message is returned', async () => {
    const { service } = setup();

    const result = await service.send(1, { receiverId: 2, content: 'Hi' } as never);

    expect(result).toEqual({ id: 50 });
  });
});

// Liste des conversations
describe('US-11 MessagesService.conversations', () => {
  it('Given a user, When listing conversations, Then the last 500 messages involving them are read', async () => {
    const { service, prisma } = setup();

    await service.conversations(1);

    expect(prisma.message.findMany).toHaveBeenCalledWith({
      where: { OR: [{ senderId: 1 }, { receiverId: 1 }] },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  });

  it('Given messages with two people, When listing conversations, Then both peers are looked up', async () => {
    const { service, prisma } = setup();
    prisma.message.findMany.mockResolvedValue(inbox());

    await service.conversations(1);

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { id: { in: [3, 2] } },
      select: { id: true, firstName: true, lastName: true, username: true },
    });
  });

  it('Given no message, When listing conversations, Then the list is empty', async () => {
    const { service } = setup();

    const result = await service.conversations(1);

    expect(result).toEqual([]);
  });

  it('Given several messages with one peer, When listing conversations, Then the newest is the last message', async () => {
    const { service, prisma } = setup();
    prisma.message.findMany.mockResolvedValue(inbox());
    prisma.user.findMany.mockResolvedValue([{ id: 2 }]);

    const result = await service.conversations(1);

    expect(result[0]?.lastMessage.id).toBe(3);
  });

  it('Given received and sent messages, When listing conversations, Then only received unread ones are counted', async () => {
    const { service, prisma } = setup();
    prisma.message.findMany.mockResolvedValue(inbox());
    prisma.user.findMany.mockResolvedValue([{ id: 2 }]);

    const result = await service.conversations(1);

    expect(result[0]?.unread).toBe(1);
  });

  it('Given only messages sent by the user, When listing conversations, Then nothing is unread', async () => {
    const { service, prisma } = setup();
    prisma.message.findMany.mockResolvedValue([{ id: 2, senderId: 1, receiverId: 2, readAt: null, createdAt: T2 }]);
    prisma.user.findMany.mockResolvedValue([{ id: 2 }]);

    const result = await service.conversations(1);

    expect(result[0]?.unread).toBe(0);
  });

  it('Given two peers, When listing conversations, Then the most recent conversation comes first', async () => {
    const { service, prisma } = setup();
    prisma.message.findMany.mockResolvedValue(inbox());
    // La base renvoie les interlocuteurs dans le désordre : le tri doit les remettre à l'endroit
    prisma.user.findMany.mockResolvedValue([{ id: 2 }, { id: 3 }]);

    const result = await service.conversations(1);

    expect(result.map((c) => c.peer.id)).toEqual([3, 2]);
  });

  it('Given a peer, When listing conversations, Then the peer details are included', async () => {
    const { service, prisma } = setup();
    prisma.message.findMany.mockResolvedValue(inbox());
    prisma.user.findMany.mockResolvedValue([{ id: 3, firstName: 'Cy' }]);

    const result = await service.conversations(1);

    expect(result[0]?.peer).toEqual({ id: 3, firstName: 'Cy' });
  });
});

// Conversation avec une personne
describe('US-11 MessagesService.thread', () => {
  it('Given a peer, When reading the thread, Then both directions are searched', async () => {
    const { service, prisma } = setup();

    await service.thread(1, 2, 1);

    expect(prisma.message.count).toHaveBeenCalledWith({
      where: { OR: [{ senderId: 1, receiverId: 2 }, { senderId: 2, receiverId: 1 }] },
    });
  });

  it('Given page 2, When reading the thread, Then thirty messages are skipped', async () => {
    const { service, prisma } = setup();

    await service.thread(1, 2, 2);

    expect(prisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 30, take: 30, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('Given received messages, When reading the thread, Then they are marked as read', async () => {
    const { service, prisma } = setup();

    await service.thread(1, 2, 1);

    expect(prisma.message.updateMany).toHaveBeenCalledWith({
      where: { senderId: 2, receiverId: 1, readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });

  it('Given messages newest first, When reading the thread, Then they are returned oldest first', async () => {
    const { service, prisma } = setup();
    prisma.message.findMany.mockResolvedValue([{ id: 3 }, { id: 2 }, { id: 1 }]);

    const result = await service.thread(1, 2, 1);

    expect(result.data.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('Given 65 messages, When reading the thread, Then the meta announces three pages of thirty', async () => {
    const { service, prisma } = setup();
    prisma.message.count.mockResolvedValue(65);

    const result = await service.thread(1, 2, 1);

    expect(result.meta).toEqual({ page: 1, pageSize: 30, total: 65, totalPages: 3 });
  });
});

// Pastille des non lus
describe('US-11 MessagesService.unreadCount', () => {
  it('Given unread messages, When counting, Then the count is wrapped in an object', async () => {
    const { service, prisma } = setup();
    prisma.message.count.mockResolvedValue(6);

    const result = await service.unreadCount(1);

    expect(result).toEqual({ count: 6 });
  });

  it('Given a user, When counting, Then only unread messages received by them are counted', async () => {
    const { service, prisma } = setup();

    await service.unreadCount(1);

    expect(prisma.message.count).toHaveBeenCalledWith({ where: { receiverId: 1, readAt: null } });
  });
});
