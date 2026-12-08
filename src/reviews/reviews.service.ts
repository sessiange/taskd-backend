// Service des avis et du profil public d'un collaborateur
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_PAGE_SIZE, paginated } from '../common/pagination.js';
import { notify } from '../common/notify.js';
import { CreateReviewDto } from './dto/review.dto.js';

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  // Laisse un avis sur l'autre partie d'une tâche validée ou clôturée
  async create(userId: number, taskId: number, dto: CreateReviewDto) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        offer: { select: { delegatorId: true } },
        applications: { where: { status: 'ACCEPTED', employeeResponseDate: { not: null } }, select: { collaboratorId: true } },
      },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');
    if (task.status !== 'VALIDATED' && task.status !== 'CLOSED') {
      throw new ConflictException('On ne peut laisser un avis qu\'après la validation de la tâche');
    }

    const collaboratorIds = task.applications.map((a) => a.collaboratorId);
    let targetId: number;

    if (userId === task.offer.delegatorId) {
      // Le délégueur évalue un collaborateur : par défaut le seul, sinon il doit préciser
      const target = dto.targetId ?? (collaboratorIds.length === 1 ? collaboratorIds[0] : undefined);
      if (target === undefined) throw new BadRequestException('Précisez targetId (collaborateur évalué)');
      if (!collaboratorIds.includes(target)) throw new BadRequestException("Ce collaborateur n'a pas travaillé sur cette tâche");
      targetId = target;
    } else if (collaboratorIds.includes(userId)) {
      // Le collaborateur évalue le délégueur
      targetId = task.offer.delegatorId;
    } else {
      throw new ForbiddenException('Vous ne participez pas à cette tâche');
    }

    try {
      const review = await this.prisma.review.create({
        data: { taskId, authorId: userId, targetId, rating: dto.rating, comment: dto.comment ?? '' },
      });
      await notify(this.prisma, targetId, 'REVIEW_RECEIVED', `Vous avez reçu un avis (${dto.rating}/5)`, '/profile');
      return review;
    } catch (error) {
      // Contrainte unique (tâche, auteur, cible) : un seul avis
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Vous avez déjà laissé un avis pour cette tâche');
      }
      throw error;
    }
  }

  // Avis reçus par un utilisateur (10 par page) avec note moyenne
  async listForUser(targetId: number, page: number) {
    const where: Prisma.ReviewWhereInput = { targetId };
    const [total, rows, agg] = await this.prisma.$transaction([
      this.prisma.review.count({ where }),
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
        include: {
          author: { select: { id: true, firstName: true, lastName: true, profession: true } },
          task: { select: { id: true, name: true } },
        },
      }),
      this.prisma.review.aggregate({ where, _avg: { rating: true } }),
    ]);
    return { ...paginated(rows, total, page, DEFAULT_PAGE_SIZE), average: agg._avg.rating };
  }

  // Profil public d'un collaborateur (écran « candidat » du front)
  async getCollaboratorProfile(collaboratorId: number) {
    const collab = await this.prisma.collaborator.findUnique({
      where: { userId: collaboratorId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, username: true, profession: true, email: true, phoneNumber: true } },
        jobProfiles: { orderBy: { rank: 'asc' } },
        cv: {
          include: {
            experiences: { orderBy: { startDate: 'desc' } },
            skills: { include: { skill: { select: { id: true, name: true } } } },
          },
        },
      },
    });
    if (!collab) throw new NotFoundException('Collaborateur introuvable');

    // Note moyenne, nombre d'avis et tâches menées à terme
    const [agg, completedTasks] = await Promise.all([
      this.prisma.review.aggregate({ where: { targetId: collaboratorId }, _avg: { rating: true }, _count: true }),
      this.prisma.task.count({
        where: {
          status: { in: ['VALIDATED', 'CLOSED'] },
          applications: { some: { collaboratorId, status: 'ACCEPTED', employeeResponseDate: { not: null } } },
        },
      }),
    ]);

    return {
      user: collab.user,
      jobProfiles: collab.jobProfiles,
      cv: collab.cv,
      rating: agg._avg.rating,
      reviewsCount: agg._count,
      completedTasks,
    };
  }
}
