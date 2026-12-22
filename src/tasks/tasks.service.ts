// Service des tâches : création, édition, publication, annulation, consultation
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { compact } from '../common/utils.js';
import { DEFAULT_PAGE_SIZE, paginated } from '../common/pagination.js';
import { expireStaleSelections } from '../common/selection-expiry.js';
import { CreateTaskDto, ListTasksDto, UpdateTaskDto } from './dto/task.dto.js';

// Statuts visibles par les collaborateurs (ouvert aux candidatures)
const OPEN_STATUSES: TaskStatus[] = ['PUBLISHED', 'SELECTING'];

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Vérifications partagées ----------

  // Vérifie que les compétences existent et sont actives
  private async assertSkills(skillIds: number[]): Promise<void> {
    if (skillIds.length === 0) return;
    const count = await this.prisma.skill.count({ where: { id: { in: skillIds }, isActive: true } });
    if (count !== skillIds.length) throw new BadRequestException('Compétence inconnue ou désactivée');
  }

  // RÈGLES DE BUDGET (hypothèse à confirmer dans le CDC) : min <= max et fourchette incluse dans celle de l'offre.
  // Une seule fonction à modifier si la règle change.
  private assertBudget(
    min: number | null | undefined,
    max: number | null | undefined,
    offer: { minBudget: number; maxBudget: number },
  ): void {
    if (min != null && max != null && max < min) {
      throw new BadRequestException('Le budget maximum doit être supérieur ou égal au minimum');
    }
    if (min != null && min < offer.minBudget) {
      throw new BadRequestException(`Le budget minimum ne peut pas être inférieur à celui de l'offre (${offer.minBudget})`);
    }
    if (max != null && max > offer.maxBudget) {
      throw new BadRequestException(`Le budget maximum ne peut pas dépasser celui de l'offre (${offer.maxBudget})`);
    }
  }

  // L'échéance doit être dans le futur
  private parseDeadline(value: string): Date {
    const date = new Date(value);
    if (date.getTime() <= Date.now()) throw new BadRequestException("L'échéance doit être dans le futur");
    return date;
  }

  // Charge une tâche appartenant au délégueur (404 sinon, pour ne pas révéler son existence)
  private async getOwnedTask(userId: number, taskId: number) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, offer: { delegatorId: userId } },
      include: { offer: { select: { minBudget: true, maxBudget: true } }, skills: true },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');
    return task;
  }

  // Convertit l'erreur "nom déjà pris dans l'offre" en 409 lisible
  private rethrowDuplicate(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('Une tâche porte déjà ce nom dans cette offre');
    }
    throw error;
  }

  // ---------- Création ----------
  async create(userId: number, offerId: number, dto: CreateTaskDto) {
    // L'offre doit appartenir au délégueur
    const offer = await this.prisma.offer.findFirst({ where: { id: offerId, delegatorId: userId } });
    if (!offer) throw new NotFoundException('Offre introuvable');

    const deadline = this.parseDeadline(dto.deadline);
    this.assertBudget(dto.minBudget, dto.maxBudget, offer);
    const skillIds = dto.skillIds ?? [];
    await this.assertSkills(skillIds);

    try {
      return await this.prisma.task.create({
        data: {
          offerId,
          name: dto.name,
          description: dto.description,
          deadline,
          // Champs facultatifs : ajoutés seulement s'ils sont fournis
          ...compact({
            minBudget: dto.minBudget,
            maxBudget: dto.maxBudget,
            requiredLevel: dto.requiredLevel,
            placesCount: dto.placesCount,
          }),
          // Compétences requises créées avec la tâche
          skills: { create: skillIds.map((skillId) => ({ skillId })) },
        },
        include: { skills: { include: { skill: { select: { id: true, name: true } } } } },
      });
    } catch (error) {
      return this.rethrowDuplicate(error);
    }
  }

  // ---------- Modification (brouillon uniquement) ----------
  async update(userId: number, taskId: number, dto: UpdateTaskDto) {
    const task = await this.getOwnedTask(userId, taskId);
    if (task.status !== 'DRAFT') throw new ConflictException('Seule une tâche en brouillon peut être modifiée');

    // Valeurs finales après fusion avec l'existant
    const min = dto.minBudget ?? task.minBudget;
    const max = dto.maxBudget ?? task.maxBudget;
    this.assertBudget(min, max, task.offer);
    const deadline = dto.deadline !== undefined ? this.parseDeadline(dto.deadline) : undefined;
    if (dto.skillIds) await this.assertSkills(dto.skillIds);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.task.update({
          where: { id: taskId },
          data: compact({
            name: dto.name,
            description: dto.description,
            deadline,
            minBudget: dto.minBudget,
            maxBudget: dto.maxBudget,
            requiredLevel: dto.requiredLevel,
            placesCount: dto.placesCount,
          }),
        });
        // Si une liste de compétences est fournie, elle remplace l'ancienne
        if (dto.skillIds) {
          await tx.taskSkill.deleteMany({ where: { taskId } });
          await tx.taskSkill.createMany({ data: dto.skillIds.map((skillId) => ({ taskId, skillId })) });
        }
      });
    } catch (error) {
      return this.rethrowDuplicate(error);
    }
    return this.getDetail(userId, taskId);
  }

  // ---------- Publication ----------
  async publish(userId: number, taskId: number) {
    const task = await this.getOwnedTask(userId, taskId);
    if (task.status !== 'DRAFT') throw new ConflictException('Seule une tâche en brouillon peut être publiée');

    // Une tâche publiée doit être complète : on liste tout ce qui manque
    const missing: string[] = [];
    if (task.minBudget == null) missing.push('budget minimum');
    if (task.maxBudget == null) missing.push('budget maximum');
    if (task.requiredLevel == null) missing.push('niveau requis');
    if (task.skills.length === 0) missing.push('au moins une compétence');
    if (task.deadline.getTime() <= Date.now()) missing.push('une échéance future');
    if (missing.length > 0) throw new BadRequestException(`Tâche incomplète, il manque : ${missing.join(', ')}`);

    return this.prisma.task.update({ where: { id: taskId }, data: { status: 'PUBLISHED' } });
  }

  // ---------- Annulation ----------
  async cancel(userId: number, taskId: number) {
    const task = await this.getOwnedTask(userId, taskId);
    // Annulable tant qu'aucun travail n'a démarré
    if (!(['DRAFT', 'PUBLISHED', 'SELECTING'] as TaskStatus[]).includes(task.status)) {
      throw new ConflictException("Cette tâche ne peut plus être annulée");
    }
    return this.prisma.$transaction(async (tx) => {
      // Les candidatures en cours sont refusées
      await tx.application.updateMany({
        where: { taskId, status: { in: ['SENT', 'ACCEPTED'] } },
        data: { status: 'REFUSED', reasonForRejection: 'Tâche annulée', decisionDate: new Date() },
      });
      return tx.task.update({ where: { id: taskId }, data: { status: 'CANCELLED' } });
    });
  }

  // ---------- Consultation ----------

  // Détail d'une tâche : le propriétaire la voit toujours, les autres seulement si elle est ouverte
  async getDetail(userId: number, taskId: number) {
    // Applique l'expiration des sélections avant de calculer les places restantes
    await expireStaleSelections(this.prisma, taskId);

    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        offer: {
          select: {
            id: true, name: true, delegatorId: true,
            delegator: { select: { user: { select: { firstName: true, lastName: true, username: true } } } },
          },
        },
        skills: { include: { skill: { select: { id: true, name: true } } } },
        files: true,
        _count: { select: { applications: { where: { status: 'ACCEPTED' } } } },
      },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');

    const isOwner = task.offer.delegatorId === userId;
    if (!isOwner && !OPEN_STATUSES.includes(task.status)) throw new NotFoundException('Tâche introuvable');

    // Retire les champs internes et ajoute les places restantes
    const { _count, offer, ...rest } = task;
    return {
      ...rest,
      offer: { id: offer.id, name: offer.name, delegator: offer.delegator.user },
      placesLeft: Math.max(0, task.placesCount - _count.applications),
      isOwner,
    };
  }

  // Liste publique paginée (10 par page) des tâches ouvertes
  async listPublic(query: ListTasksDto) {
    const page = query.page ?? 1;

    // Remet à jour les sélections expirées pour que les places affichées soient exactes
    await expireStaleSelections(this.prisma);

    // Conditions : tâche ouverte, échéance future, puis filtres demandés
    const where: Prisma.TaskWhereInput = {
      status: { in: OPEN_STATUSES },
      deadline: { gt: new Date() },
      ...(query.q
        ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { description: { contains: query.q, mode: 'insensitive' } }] }
        : {}),
      ...(query.skillId !== undefined ? { skills: { some: { skillId: query.skillId } } } : {}),
      ...(query.level ? { requiredLevel: query.level } : {}),
      // Chevauchement de fourchettes : max de la tâche >= min demandé, min de la tâche <= max demandé
      ...(query.minBudget !== undefined ? { maxBudget: { gte: query.minBudget } } : {}),
      ...(query.maxBudget !== undefined ? { minBudget: { lte: query.maxBudget } } : {}),
    };

    const orderBy: Prisma.TaskOrderByWithRelationInput =
      query.sort === 'deadline' ? { deadline: 'asc' } : query.sort === 'budget' ? { maxBudget: 'desc' } : { createdAt: 'desc' };

    // Total et page demandée en une seule transaction
    const [total, tasks] = await this.prisma.$transaction([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        orderBy,
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
        select: {
          id: true, name: true, description: true, deadline: true, status: true,
          minBudget: true, maxBudget: true, requiredLevel: true, placesCount: true, createdAt: true,
          offer: { select: { id: true, name: true } },
          skills: { select: { skill: { select: { id: true, name: true } } } },
          _count: { select: { applications: { where: { status: 'ACCEPTED' } } } },
        },
      }),
    ]);

    // Ajoute les places restantes
    const data = tasks.map(({ _count, ...task }) => ({
      ...task,
      placesLeft: Math.max(0, task.placesCount - _count.applications),
    }));
    return paginated(data, total, page, DEFAULT_PAGE_SIZE);
  }

  // Garde-fou utilisé par les contrôleurs : refuse une action sur la tâche d'un autre
  assertOwner(ownerId: number, userId: number): void {
    if (ownerId !== userId) throw new ForbiddenException('Cette tâche ne vous appartient pas');
  }
}
