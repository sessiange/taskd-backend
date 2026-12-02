// Service des offres (côté délégueur)
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { compact } from '../common/utils.js';
import { OFFERS_PAGE_SIZE, paginated } from '../common/pagination.js';
import { deriveOfferStatus } from '../common/offer-status.js';
import { CreateOfferDto, ListOffersDto, UpdateOfferDto } from './dto/offer.dto.js';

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
      include: { tasks: { select: { status: true } } },
    });

    // Ajoute le statut déduit et retire la liste brute des tâches
    const withStatus = offers.map(({ tasks, ...offer }) => ({
      ...offer,
      status: deriveOfferStatus(tasks.map((t) => t.status)),
      tasksCount: tasks.length,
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
}
