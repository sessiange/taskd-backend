// Service des notifications (la création se fait via common/notify.ts depuis les autres services)
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_PAGE_SIZE, PaginationDto, paginated } from '../common/pagination.js';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  // Liste paginée de mes notifications (filtre : seulement les non lues)
  async list(userId: number, query: PaginationDto, unreadOnly: boolean) {
    const page = query.page ?? 1;
    const where: Prisma.NotificationWhereInput = { userId, ...(unreadOnly ? { isRead: false } : {}) };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
      }),
    ]);
    return paginated(rows, total, page, DEFAULT_PAGE_SIZE);
  }

  // Nombre de notifications non lues (pastille du front)
  async unreadCount(userId: number) {
    return { count: await this.prisma.notification.count({ where: { userId, isRead: false } }) };
  }

  // Marque une notification comme lue (uniquement si elle m'appartient)
  async markRead(userId: number, id: number): Promise<void> {
    await this.prisma.notification.updateMany({ where: { id, userId }, data: { isRead: true } });
  }

  // Marque toutes mes notifications comme lues
  async markAllRead(userId: number): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
  }
}
