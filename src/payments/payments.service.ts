// Service d'historique des paiements (SIMULATION : séquestre puis paiement, sans vrai prélèvement)
import { Injectable } from '@nestjs/common';
import { PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_PAGE_SIZE, PaginationDto, paginated } from '../common/pagination.js';
import { IsEnum, IsOptional } from 'class-validator';

// GET /payments/mine?status=&page=
export class ListPaymentsDto extends PaginationDto {
  @IsOptional() @IsEnum(PaymentStatus)
  status?: PaymentStatus;
}

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  // Mes paiements (en tant que payeur ou bénéficiaire) avec les totaux par statut
  async mine(userId: number, query: ListPaymentsDto) {
    const page = query.page ?? 1;
    const where: Prisma.PaymentWhereInput = {
      OR: [{ delegatorId: userId }, { collaboratorId: userId }],
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, rows, totals] = await this.prisma.$transaction([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
        include: {
          task: { select: { id: true, name: true } },
          delegator: { select: { firstName: true, lastName: true } },
          collaborator: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.payment.groupBy({
        by: ['status'],
        where: { OR: [{ delegatorId: userId }, { collaboratorId: userId }] },
        _sum: { amount: true },
        orderBy: { status: 'asc' },
      }),
    ]);

    // Format proche de l'écran « historique » du front
    const data = rows.map((p) => {
      const iPay = p.delegatorId === userId;
      const other = iPay ? p.collaborator : p.delegator;
      return {
        id: p.id,
        reference: p.reference,
        label: p.task.name,
        taskId: p.task.id,
        counterpart: `${other.firstName} ${other.lastName}`,
        direction: iPay ? 'OUT' : 'IN', // OUT = je paie, IN = je reçois
        amount: p.amount,
        currency: p.currency,
        date: p.paidAt ?? p.createdAt,
        status: p.status,
      };
    });

    // Totaux par statut (ex : { ESCROW: 50000, PAID: 120000 })
    const summary: Record<string, number> = {};
    for (const t of totals) {
      const sum = t._sum;
      summary[t.status] = sum && typeof sum === 'object' ? (sum.amount ?? 0) : 0;
    }
    return { ...paginated(data, total, page, DEFAULT_PAGE_SIZE), summary };
  }
}
