// Service des offres (côté délégueur)
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { compact } from '../common/utils.js';
import { DEFAULT_PAGE_SIZE, OFFERS_PAGE_SIZE, paginated } from '../common/pagination.js';
import { deriveOfferStatus } from '../common/offer-status.js';
import { CreateOfferDto, ListOffersDto, UpdateOfferDto } from './dto/offer.dto.js';
import { PublicOffersDto } from './dto/public-offers.dto.js';

// Statuts de tâche ouverts aux candidatures
const OPEN_STATUSES: TaskStatus[] = ['PUBLISHED', 'SELECTING'];

@Injectable()
export class OffersService {
  constructor(private readonly prisma: PrismaService) {}

  // Crée une offre vide (sans tâche)
  async create(userId: number, dto: CreateOfferDto) {
    if (dto.maxBudget < dto.minBudget) {
      throw new BadRequestException('Le budget maximum doit être supérieur ou égal au minimum');
    }
    const offer = await this.prisma.offer.create({
      data: {
        delegatorId: userId,
        name: dto.name,
        minBudget: dto.minBudget,
        maxBudget: dto.maxBudget,
        ...compact({ description: dto.description }),
      },
    });
    return { ...offer, status: deriveOfferStatus([]), tasksCount: 0 };
  }

  // Liste paginée (5 par page) des offres du délégueur, avec filtre sur le statut déduit
  async list(userId: number, query: ListOffersDto) {
    const page = query.page ?? 1;

    // Filtre sur le nom en base
    const where: Prisma.OfferWhereInput = {
      delegatorId: userId,
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const orderBy: Prisma.OfferOrderByWithRelationInput =
      query.sort === 'oldest' ? { createdAt: 'asc' } : query.sort === 'name' ? { name: 'asc' } : { createdAt: 'desc' };

    // Le statut étant déduit des tâches, on charge les offres avec le statut de leurs tâches
    // et on filtre/pagine en mémoire (volume faible pour un délégueur).
    const offers = await this.prisma.offer.findMany({
      where,
      orderBy,
      include: { tasks: { select: { status: true, deadline: true, skills: { select: { skill: { select: { name: true } } } } } } },
    });

    // Ajoute le statut déduit et retire la liste brute des tâches
    const withStatus = offers.map(({ tasks, ...offer }) => ({
      ...offer,
      status: deriveOfferStatus(tasks.map((t) => t.status)),
      tasksCount: tasks.length,
      // Tâches encore ouvertes aux candidatures
      availableTasksCount: tasks.filter((t) => t.status === 'PUBLISHED' || t.status === 'SELECTING').length,
      // Échéance la plus proche parmi les tâches non annulées (null s'il n'y en a pas)
      deadline: tasks.filter((t) => t.status !== 'CANCELLED').map((t) => t.deadline).sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
      // Compétences de toutes les tâches, sans doublon
      skills: [...new Set(tasks.flatMap((t) => t.skills.map((s) => s.skill.name)))],
    }));

    // Filtre par statut si demandé
    const filtered = query.status ? withStatus.filter((o) => o.status === query.status) : withStatus;

    // Découpe la page demandée
    const start = (page - 1) * OFFERS_PAGE_SIZE;
    return paginated(filtered.slice(start, start + OFFERS_PAGE_SIZE), filtered.length, page, OFFERS_PAGE_SIZE);
  }

  // Détail d'une offre avec ses tâches et le nombre de candidatures par tâche
  async getOne(userId: number, offerId: number) {
    const offer = await this.prisma.offer.findFirst({
      where: { id: offerId, delegatorId: userId }, // 404 si l'offre n'est pas la sienne
      include: {
        tasks: {
          orderBy: { createdAt: 'asc' },
          include: {
            skills: { include: { skill: { select: { id: true, name: true } } } },
            _count: { select: { applications: true } },
          },
        },
      },
    });
    if (!offer) throw new NotFoundException('Offre introuvable');
    return { ...offer, status: deriveOfferStatus(offer.tasks.map((t) => t.status)) };
  }

  // Modifie les informations de l'offre
  async update(userId: number, offerId: number, dto: UpdateOfferDto) {
    const offer = await this.prisma.offer.findFirst({ where: { id: offerId, delegatorId: userId } });
    if (!offer) throw new NotFoundException('Offre introuvable');

    // Vérifie la cohérence des budgets après fusion avec l'existant
    const min = dto.minBudget ?? offer.minBudget;
    const max = dto.maxBudget ?? offer.maxBudget;
    if (max < min) throw new BadRequestException('Le budget maximum doit être supérieur ou égal au minimum');

    return this.prisma.offer.update({
      where: { id: offerId },
      data: compact({
        name: dto.name,
        minBudget: dto.minBudget,
        maxBudget: dto.maxBudget,
        description: dto.description,
      }),
    });
  }

  // ---------- Côté collaborateur : parcourir les offres ----------

  // Condition d'une tâche ouverte (statut ouvert et échéance future), avec filtre de compétence éventuel
  private openTaskFilter(skillId?: number): Prisma.TaskWhereInput {
    return {
      status: { in: OPEN_STATUSES },
      deadline: { gt: new Date() },
      ...(skillId !== undefined ? { skills: { some: { skillId } } } : {}),
    };
  }

  // Liste paginée (10 par page) des offres qui ont au moins une tâche ouverte
  async listPublic(query: PublicOffersDto) {
    const page = query.page ?? 1;
    const openTask = this.openTaskFilter(query.skillId);

    const where: Prisma.OfferWhereInput = {
      tasks: { some: openTask },
      ...(query.q
        ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { description: { contains: query.q, mode: 'insensitive' } }] }
        : {}),
    };

    const [total, offers] = await this.prisma.$transaction([
      this.prisma.offer.count({ where }),
      this.prisma.offer.findMany({
        where,
        orderBy: query.sort === 'budget' ? { maxBudget: 'desc' } : { createdAt: 'desc' },
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
        include: {
          delegator: { select: { user: { select: { firstName: true, lastName: true } } } },
          // On ne charge que les tâches ouvertes (pour le décompte, l'échéance et les compétences)
          tasks: { where: openTask, select: { deadline: true, skills: { select: { skill: { select: { name: true } } } } } },
        },
      }),
    ]);

    const data = offers.map((o) => ({
      id: o.id,
      name: o.name,
      description: o.description,
      minBudget: o.minBudget,
      maxBudget: o.maxBudget,
      currency: o.currency,
      createdAt: o.createdAt,
      // Échéance = la plus proche parmi les tâches ouvertes
      deadline: new Date(Math.min(...o.tasks.map((t) => t.deadline.getTime()))),
      availableTasksCount: o.tasks.length,
      delegatorName: `${o.delegator.user.firstName} ${o.delegator.user.lastName}`,
      // Compétences de toutes les tâches ouvertes, sans doublon
      skills: [...new Set(o.tasks.flatMap((t) => t.skills.map((s) => s.skill.name)))],
    }));
    return paginated(data, total, page, DEFAULT_PAGE_SIZE);
  }

  // Détail public d'une offre : informations, tâches ouvertes, note du délégueur
  async getPublic(offerId: number) {
    const openTask = this.openTaskFilter();
    const offer = await this.prisma.offer.findFirst({
      where: { id: offerId, tasks: { some: openTask } },
      include: {
        delegator: { select: { userId: true, user: { select: { id: true, firstName: true, lastName: true, username: true } } } },
        tasks: {
          where: openTask,
          orderBy: { deadline: 'asc' },
          include: {
            skills: { include: { skill: { select: { id: true, name: true } } } },
            files: { select: { id: true, name: true, type: true, size: true } },
            quiz: { select: { id: true } },
            _count: { select: { applications: { where: { status: 'ACCEPTED' } } } },
          },
        },
      },
    });
    if (!offer) throw new NotFoundException('Offre introuvable');

    // Note moyenne du délégueur
    const rating = await this.prisma.review.aggregate({
      where: { targetId: offer.delegator.userId },
      _avg: { rating: true },
      _count: true,
    });

    const { delegator, tasks, ...rest } = offer;
    return {
      ...rest,
      delegator: { ...delegator.user, rating: rating._avg.rating, reviewsCount: rating._count },
      tasks: tasks.map(({ _count, quiz, ...t }) => ({ ...t, hasQuiz: !!quiz, placesLeft: Math.max(0, t.placesCount - _count.applications) })),
    };
  }
}
