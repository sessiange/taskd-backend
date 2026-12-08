// Service des candidatures : postuler, retirer, sélectionner, confirmer, décliner
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProfileService } from '../profile/profile.service.js';
import { DEFAULT_PAGE_SIZE, paginated } from '../common/pagination.js';
import { expireStaleSelections, syncSelectionStatus } from '../common/selection-expiry.js';
import { notify } from '../common/notify.js';
import { AcceptDto, ApplyDto, ListApplicationsDto, RefuseDto } from './dto/application.dto.js';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profile: ProfileService,
  ) {}

  // Verrouille la ligne de la tâche jusqu'à la fin de la transaction.
  // Deux sélections simultanées sont ainsi traitées l'une après l'autre : pas de place vendue deux fois.
  private async lockTask(tx: Prisma.TransactionClient, taskId: number): Promise<void> {
    await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${taskId} FOR UPDATE`;
  }

  // ---------- Côté collaborateur ----------

  // Postuler à une tâche
  async apply(userId: number, taskId: number, dto: ApplyDto) {
    await expireStaleSelections(this.prisma, taskId);

    // Le profil doit être complet pour postuler
    if (!(await this.profile.isComplete(userId))) {
      throw new ForbiddenException('Complétez votre profil (profil métier et CV) avant de postuler');
    }

    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: { offer: { select: { delegatorId: true } } },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');

    // On ne postule pas à sa propre tâche (compte à la fois délégueur et collaborateur)
    if (task.offer.delegatorId === userId) throw new ForbiddenException('Vous ne pouvez pas postuler à votre propre tâche');
    // La tâche doit être ouverte et son échéance non dépassée
    if (task.status !== 'PUBLISHED' && task.status !== 'SELECTING') throw new ConflictException("Cette tâche n'accepte pas de candidatures");
    if (task.deadline.getTime() <= Date.now()) throw new ConflictException('La date limite de cette tâche est dépassée');

    try {
      const created = await this.prisma.application.create({
        data: { collaboratorId: userId, taskId, motivationMessage: dto.motivationMessage ?? '' },
      });
      // Le délégueur est prévenu d'une nouvelle candidature
      await notify(this.prisma, task.offer.delegatorId, 'APPLICATION_RECEIVED', `Nouvelle candidature pour « ${task.name} »`, `/tasks/${taskId}`);
      return created;
    } catch (error) {
      // Clé primaire (collaborateur, tâche) : une seule candidature par tâche
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Vous avez déjà postulé à cette tâche');
      }
      throw error;
    }
  }

  // Mes candidatures (10 par page)
  async listMine(userId: number, query: ListApplicationsDto) {
    const page = query.page ?? 1;
    await expireStaleSelections(this.prisma);

    const where: Prisma.ApplicationWhereInput = {
      collaboratorId: userId,
      ...(query.status ? { status: query.status } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.application.count({ where }),
      this.prisma.application.findMany({
        where,
        orderBy: { applicationDate: 'desc' },
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
        include: {
          task: {
            select: {
              id: true, name: true, deadline: true, status: true,
              offer: { select: { id: true, name: true, delegator: { select: { user: { select: { firstName: true, lastName: true } } } } } },
            },
          },
        },
      }),
    ]);
    return paginated(rows, total, page, DEFAULT_PAGE_SIZE);
  }

  // Retirer sa candidature (seulement tant qu'elle n'a pas été traitée)
  async withdraw(userId: number, taskId: number) {
    const app = await this.prisma.application.findUnique({
      where: { collaboratorId_taskId: { collaboratorId: userId, taskId } },
    });
    if (!app) throw new NotFoundException('Candidature introuvable');
    if (app.status !== 'SENT') throw new ConflictException('Seule une candidature envoyée peut être retirée');

    return this.prisma.application.update({
      where: { collaboratorId_taskId: { collaboratorId: userId, taskId } },
      data: { status: 'WITHDRAWN', withdrawalDate: new Date() },
    });
  }

  // Confirmer sa sélection (dans les 48 h)
  async confirm(userId: number, taskId: number) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockTask(tx, taskId);
      await expireStaleSelections(tx, taskId); // Une réponse tardive est refusée

      const app = await this.getPendingSelection(tx, userId, taskId);

      // Enregistre la réponse
      const updated = await tx.application.update({
        where: { collaboratorId_taskId: { collaboratorId: userId, taskId } },
        data: { employeeResponseDate: new Date() },
      });

      // Si toutes les places sont confirmées, la tâche est attribuée et les autres candidatures refusées
      const task = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: { placesCount: true, name: true, offer: { select: { delegatorId: true } } },
      });
      // Le montant convenu est placé en séquestre (simulation de paiement)
      await tx.payment.create({
        data: {
          taskId,
          delegatorId: task.offer.delegatorId,
          collaboratorId: userId,
          amount: app.agreedAmount ?? 0,
          reference: `PAY-${Date.now().toString(36).toUpperCase()}-${taskId}-${userId}`,
          status: 'ESCROW',
        },
      });
      // Le délégueur est prévenu de la confirmation
      await notify(tx, task.offer.delegatorId, 'SELECTION_CONFIRMED', `Le collaborateur a confirmé « ${task.name} »`, '/tracking');
      const confirmed = await tx.application.count({
        where: { taskId, status: 'ACCEPTED', employeeResponseDate: { not: null } },
      });
      if (confirmed >= task.placesCount) {
        await tx.task.update({ where: { id: taskId }, data: { status: 'ASSIGNED' } });
        await tx.application.updateMany({
          where: { taskId, status: 'SENT' },
          data: { status: 'REFUSED', reasonForRejection: 'Toutes les places sont pourvues', decisionDate: new Date() },
        });
      }
      return { ...updated, motivationMessage: app.motivationMessage };
    });
  }

  // Décliner sa sélection (dans les 48 h)
  async decline(userId: number, taskId: number) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockTask(tx, taskId);
      await expireStaleSelections(tx, taskId);
      await this.getPendingSelection(tx, userId, taskId);

      const updated = await tx.application.update({
        where: { collaboratorId_taskId: { collaboratorId: userId, taskId } },
        data: { status: 'DECLINED', employeeResponseDate: new Date() },
      });
      // La place se libère : la tâche peut redevenir "Publiée"
      await syncSelectionStatus(tx, taskId);
      const info = await tx.task.findUniqueOrThrow({ where: { id: taskId }, select: { name: true, offer: { select: { delegatorId: true } } } });
      await notify(tx, info.offer.delegatorId, 'SELECTION_DECLINED', `Un candidat a décliné « ${info.name} »`, `/tasks/${taskId}`);
      return updated;
    });
  }

  // Charge une candidature retenue et en attente de réponse (sinon erreur claire)
  private async getPendingSelection(tx: Prisma.TransactionClient, userId: number, taskId: number) {
    const app = await tx.application.findUnique({
      where: { collaboratorId_taskId: { collaboratorId: userId, taskId } },
    });
    if (!app) throw new NotFoundException('Candidature introuvable');
    if (app.status === 'EXPIRED') throw new ConflictException('Le délai de 48 h pour répondre est dépassé');
    if (app.status !== 'ACCEPTED' || app.employeeResponseDate !== null) {
      throw new ConflictException("Aucune sélection en attente de réponse pour cette tâche");
    }
    return app;
  }

  // ---------- Côté délégueur ----------

  // Vérifie que la tâche appartient au délégueur
  private async assertTaskOwner(userId: number, taskId: number) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, offer: { delegatorId: userId } },
      select: { id: true },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');
  }

  // Liste des candidats d'une tâche (10 par page)
  async listForTask(userId: number, taskId: number, query: ListApplicationsDto) {
    await this.assertTaskOwner(userId, taskId);
    await expireStaleSelections(this.prisma, taskId);

    const page = query.page ?? 1;
    const where: Prisma.ApplicationWhereInput = { taskId, ...(query.status ? { status: query.status } : {}) };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.application.count({ where }),
      this.prisma.application.findMany({
        where,
        orderBy: { applicationDate: 'asc' },
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
        include: {
          collaborator: {
            select: {
              user: { select: { id: true, firstName: true, lastName: true, username: true, profession: true } },
              // Titre affiché = profil métier de rang 1
              jobProfiles: { orderBy: { rank: 'asc' }, take: 1, select: { title: true } },
              cv: { select: { function: true, biography: true, skills: { select: { functionSkill: true, skill: { select: { id: true, name: true } } } } } },
            },
          },
        },
      }),
    ]);

    // Score de quiz, note moyenne et nombre d'avis de chaque candidat de la page
    const ids = rows.map((r) => r.collaboratorId);
    const quiz = await this.prisma.quiz.findUnique({ where: { taskId }, select: { id: true } });
    const attempts = quiz
      ? await this.prisma.quizAttempt.findMany({
          where: { quizId: quiz.id, collaboratorId: { in: ids } },
          select: { collaboratorId: true, score: true },
        })
      : [];
    const ratings = await this.prisma.review.groupBy({
      by: ['targetId'],
      where: { targetId: { in: ids } },
      _avg: { rating: true },
      _count: { _all: true },
      orderBy: { targetId: 'asc' },
    });

    const data = rows.map((r) => {
      const rating = ratings.find((x) => x.targetId === r.collaboratorId);
      return {
        ...r,
        quizScore: attempts.find((a) => a.collaboratorId === r.collaboratorId)?.score ?? null,
        rating: rating?._avg.rating ?? null,
        reviewsCount: rating?._count._all ?? 0,
      };
    });
    return paginated(data, total, page, DEFAULT_PAGE_SIZE);
  }

  // Sélectionner un candidat : contrôle des places dans une transaction verrouillée
  async accept(userId: number, taskId: number, collaboratorId: number, dto: AcceptDto) {
    await this.assertTaskOwner(userId, taskId);

    return this.prisma.$transaction(async (tx) => {
      await this.lockTask(tx, taskId);
      await expireStaleSelections(tx, taskId); // Libère d'abord les places expirées

      const task = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
      if (task.status !== 'PUBLISHED' && task.status !== 'SELECTING') {
        throw new ConflictException("Cette tâche n'est plus ouverte à la sélection");
      }

      const app = await tx.application.findUnique({
        where: { collaboratorId_taskId: { collaboratorId, taskId } },
      });
      if (!app) throw new NotFoundException('Candidature introuvable');
      if (app.status !== 'SENT') throw new ConflictException("Cette candidature n'est plus en attente");

      // Le montant convenu doit rester dans la fourchette de la tâche
      if (task.minBudget !== null && dto.agreedAmount < task.minBudget) {
        throw new BadRequestException(`Le montant ne peut pas être inférieur à ${task.minBudget}`);
      }
      if (task.maxBudget !== null && dto.agreedAmount > task.maxBudget) {
        throw new BadRequestException(`Le montant ne peut pas dépasser ${task.maxBudget}`);
      }

      // Contrôle des places : candidats déjà retenus (en attente ou confirmés)
      const taken = await tx.application.count({ where: { taskId, status: 'ACCEPTED' } });
      if (taken >= task.placesCount) throw new ConflictException('Toutes les places sont déjà attribuées');

      // Retient le candidat : 48 h pour répondre à partir de decisionDate
      const updated = await tx.application.update({
        where: { collaboratorId_taskId: { collaboratorId, taskId } },
        data: { status: 'ACCEPTED', decisionDate: new Date(), agreedAmount: dto.agreedAmount },
      });
      // La tâche passe "En sélection" dès le premier candidat retenu
      if (task.status === 'PUBLISHED') {
        await tx.task.update({ where: { id: taskId }, data: { status: 'SELECTING' } });
      }
      // Le collaborateur est prévenu : 48 h pour répondre
      await notify(tx, collaboratorId, 'SELECTED', `Vous êtes retenu pour « ${task.name} ». Répondez sous 48 h.`, '/applications');
      return updated;
    });
  }

  // Refuser un candidat
  async refuse(userId: number, taskId: number, collaboratorId: number, dto: RefuseDto) {
    await this.assertTaskOwner(userId, taskId);

    const app = await this.prisma.application.findUnique({
      where: { collaboratorId_taskId: { collaboratorId, taskId } },
    });
    if (!app) throw new NotFoundException('Candidature introuvable');
    if (app.status !== 'SENT') throw new ConflictException("Cette candidature n'est plus en attente");

    const refused = await this.prisma.application.update({
      where: { collaboratorId_taskId: { collaboratorId, taskId } },
      data: {
        status: 'REFUSED',
        decisionDate: new Date(),
        ...(dto.reason !== undefined ? { reasonForRejection: dto.reason } : {}),
      },
    });
    // Le collaborateur est prévenu du refus
    const info = await this.prisma.task.findUniqueOrThrow({ where: { id: taskId }, select: { name: true } });
    await notify(this.prisma, collaboratorId, 'APPLICATION_REFUSED', `Votre candidature pour « ${info.name} » n'a pas été retenue`, '/applications');
    return refused;
  }
}
