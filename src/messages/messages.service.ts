// Service de messagerie entre utilisateurs
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { compact } from '../common/utils.js';
import { paginated } from '../common/pagination.js';
import { SendMessageDto } from './dto/message.dto.js';

const THREAD_PAGE_SIZE = 30; // messages par page dans une conversation

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  // Envoie un message
  async send(userId: number, dto: SendMessageDto) {
    if (dto.receiverId === userId) throw new BadRequestException('Vous ne pouvez pas vous écrire à vous-même');
    const receiver = await this.prisma.user.findUnique({ where: { id: dto.receiverId }, select: { id: true } });
    if (!receiver) throw new NotFoundException('Destinataire introuvable');

    return this.prisma.message.create({
      data: { senderId: userId, receiverId: dto.receiverId, content: dto.content, ...compact({ taskId: dto.taskId }) },
    });
  }

  // Liste des conversations : dernier message et nombre de non lus par interlocuteur
  async conversations(userId: number) {
    // On charge les 500 derniers messages impliquant l'utilisateur et on regroupe en mémoire
    const messages = await this.prisma.message.findMany({
      where: { OR: [{ senderId: userId }, { receiverId: userId }] },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const byPeer = new Map<number, { lastMessage: (typeof messages)[number]; unread: number }>();
    for (const m of messages) {
      const peerId = m.senderId === userId ? m.receiverId : m.senderId;
      let entry = byPeer.get(peerId);
      if (!entry) {
        entry = { lastMessage: m, unread: 0 }; // le premier rencontré est le plus récent
        byPeer.set(peerId, entry);
      }
      if (m.receiverId === userId && m.readAt === null) entry.unread += 1;
    }

    // Noms des interlocuteurs
    const peers = await this.prisma.user.findMany({
      where: { id: { in: [...byPeer.keys()] } },
      select: { id: true, firstName: true, lastName: true, username: true },
    });
    return peers
      .map((p) => ({ peer: p, ...byPeer.get(p.id)! }))
      .sort((a, b) => b.lastMessage.createdAt.getTime() - a.lastMessage.createdAt.getTime());
  }

  // Conversation avec un interlocuteur (marque les messages reçus comme lus)
  async thread(userId: number, peerId: number, page: number) {
    const where = {
      OR: [
        { senderId: userId, receiverId: peerId },
        { senderId: peerId, receiverId: userId },
      ],
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.message.count({ where }),
      this.prisma.message.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * THREAD_PAGE_SIZE,
        take: THREAD_PAGE_SIZE,
      }),
    ]);
    // Les messages reçus de cet interlocuteur sont maintenant lus
    await this.prisma.message.updateMany({
      where: { senderId: peerId, receiverId: userId, readAt: null },
      data: { readAt: new Date() },
    });
    // On renvoie du plus ancien au plus récent pour l'affichage
    return paginated(rows.reverse(), total, page, THREAD_PAGE_SIZE);
  }

  // Nombre total de messages non lus (pastille du front)
  async unreadCount(userId: number) {
    return { count: await this.prisma.message.count({ where: { receiverId: userId, readAt: null } }) };
  }
}
