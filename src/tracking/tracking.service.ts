// Service de suivi : vie d'une tâche après son attribution
// ATTRIBUÉE -> EN COURS -> LIVRÉE -> VALIDÉE -> CLÔTURÉE (ou EN LITIGE)
// Simplification : le statut est porté par la tâche ; si elle a plusieurs places, n'importe quel
// collaborateur confirmé peut faire avancer la tâche.
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_PAGE_SIZE, paginated } from '../common/pagination.js';
import { notify } from '../common/notify.js';
import { DisputeDto, ListTrackingDto, ResolveDisputeDto } from './dto/tracking.dto.js';

// Statuts qui apparaissent dans l'écran de suivi
const TRACKED: TaskStatus[] = ['ASSIGNED', 'IN_PROGRESS', 'DELIVERED', 'VALIDATED', 'DISPUTED', 'CLOSED'];

// Condition Prisma : candidature retenue ET confirmée par le collaborateur
const CONFIRMED = { status: 'ACCEPTED', employeeResponseDate: { not: null } } as const;

@Injectable()
export class TrackingService {
  constructor(private readonly prisma: PrismaService) {}

  // Charge la tâche avec son délégueur et ses collaborateurs confirmés
  private async load(taskId: number) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        offer: { select: { delegatorId: true } },
        applications: { where: CONFIRMED, select: { collaboratorId: true, agreedAmount: true } },
      },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');
    return task;
  }

  // Exige que l'utilisateur soit le délégueur de la tâche
  private assertDelegator(userId: number, task: { offer: { delegatorId: number } }): void {
    if (task.offer.delegatorId !== userId) throw new ForbiddenException('Réservé au délégueur de cette tâche');
  }

  // Exige que l'utilisateur soit un collaborateur confirmé sur la tâche
  private assertCollaborator(userId: number, task: { applications: { collaboratorId: number }[] }): void {
    if (!task.applications.some((a) => a.collaboratorId === userId)) {
      throw new ForbiddenException('Réservé au collaborateur retenu sur cette tâche');
    }
  }

  // Exige un statut précis (sinon 409 avec message clair)
  private assertStatus(task: { status: TaskStatus }, allowed: TaskStatus[], action: string): void {
    if (!allowed.includes(task.status)) {
      throw new ConflictException(`Impossible de ${action} : la tâche est au statut ${task.status}`);
    }
  }

  // ---------- Liste de suivi (délégueur ET collaborateur) ----------
  async mine(userId: number, query: ListTrackingDto) {
    const page = query.page ?? 1;

    // Mes tâches suivies : celles de mes offres, ou celles où je suis collaborateur confirmé
    const where: Prisma.TaskWhereInput = {
      status: query.status ? query.status : { in: TRACKED },
      OR: [{ offer: { delegatorId: userId } }, { applications: { some: { collaboratorId: userId, ...CONFIRMED } } }],
    };
    // Si un statut hors suivi est demandé, on ne renvoie rien
    if (query.status && !TRACKED.includes(query.status)) return paginated([], 0, page, DEFAULT_PAGE_SIZE);

    const [total, tasks] = await this.prisma.$transaction([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        orderBy: { deadline: 'asc' },
        skip: (page - 1) * DEFAULT_PAGE_SIZE,
        take: DEFAULT_PAGE_SIZE,
        include: {
          offer: {
            select: {
              name: true, delegatorId: true,
              delegator: { select: { user: { select: { firstName: true, lastName: true } } } },
            },
          },
          applications: {
            where: CONFIRMED,
            select: {
              collaboratorId: true, agreedAmount: true,
              collaborator: { select: { user: { select: { firstName: true, lastName: true } } } },
            },
          },
        },
      }),
    ]);

    // Format proche de l'écran de suivi du front
    const data = tasks.map((t) => {
      const iAmDelegator = t.offer.delegatorId === userId;
      const names = t.applications.map((a) => `${a.collaborator.user.firstName} ${a.collaborator.user.lastName}`);
      const mine = t.applications.find((a) => a.collaboratorId === userId);
      return {
        id: t.id,
        taskTitle: t.name,
        offerTitle: t.offer.name,
        myRole: iAmDelegator ? 'DELEGATOR' : 'COLLABORATOR',
        counterpartIds: iAmDelegator ? t.applications.map((a) => a.collaboratorId) : [t.offer.delegatorId],
        // L'autre partie : les collaborateurs si je délègue, le délégueur sinon
        counterpartName: iAmDelegator
          ? names.join(', ')
          : `${t.offer.delegator.user.firstName} ${t.offer.delegator.user.lastName}`,
        // Mon montant si je suis collaborateur, le total si je suis délégueur
        budget: iAmDelegator ? t.applications.reduce((sum, a) => sum + (a.agreedAmount ?? 0), 0) : (mine?.agreedAmount ?? 0),
        deadline: t.deadline,
        status: t.status,
        progress: t.progress,
        disputeReason: t.disputeReason,
      };
    });
    return paginated(data, total, page, DEFAULT_PAGE_SIZE);
  }

  // ---------- Collaborateur : démarrer ----------
  async start(userId: number, taskId: number) {
    const task = await this.load(taskId);
    this.assertCollaborator(userId, task);
    this.assertStatus(task, ['ASSIGNED'], 'démarrer');
    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: { status: 'IN_PROGRESS', startedAt: new Date() },
    });
    await notify(this.prisma, task.offer.delegatorId, 'TASK_STARTED', `Le travail a démarré sur « ${task.name} »`, `/tracking`);
    return updated;
  }

  // ---------- Collaborateur : mettre à jour l'avancement ----------
  async setProgress(userId: number, taskId: number, progress: number) {
    const task = await this.load(taskId);
    this.assertCollaborator(userId, task);
    this.assertStatus(task, ['IN_PROGRESS'], "modifier l'avancement");
    return this.prisma.task.update({ where: { id: taskId }, data: { progress } });
  }

  // ---------- Collaborateur : livrer ----------
  async deliver(userId: number, taskId: number) {
    const task = await this.load(taskId);
    this.assertCollaborator(userId, task);
    this.assertStatus(task, ['IN_PROGRESS'], 'livrer');
    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: { status: 'DELIVERED', progress: 100, deliveredAt: new Date() },
    });
    await notify(this.prisma, task.offer.delegatorId, 'TASK_DELIVERED', `« ${task.name} » a été livrée, à vous de valider`, `/tracking`);
    return updated;
  }

  // ---------- Délégueur : valider la livraison (libère le paiement) ----------
  async validate(userId: number, taskId: number) {
    const task = await this.load(taskId);
    this.assertDelegator(userId, task);
    this.assertStatus(task, ['DELIVERED'], 'valider');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id: taskId },
        data: { status: 'VALIDATED', validatedAt: new Date() },
      });
      // Le séquestre devient un paiement effectué (simulation)
      await tx.payment.updateMany({
        where: { taskId, status: 'ESCROW' },
        data: { status: 'PAID', paidAt: new Date() },
      });
      // Chaque collaborateur est prévenu
      for (const a of task.applications) {
        await notify(tx, a.collaboratorId, 'TASK_VALIDATED', `Votre livraison de « ${task.name} » est validée, paiement libéré`, `/payments`);
      }
      return updated;
    });
  }

  // ---------- Délégueur : clôturer ----------
  async close(userId: number, taskId: number) {
    const task = await this.load(taskId);
    this.assertDelegator(userId, task);
    this.assertStatus(task, ['VALIDATED'], 'clôturer');
    return this.prisma.task.update({ where: { id: taskId }, data: { status: 'CLOSED' } });
  }

  // ---------- Délégueur OU collaborateur : ouvrir un litige ----------
  async dispute(userId: number, taskId: number, dto: DisputeDto) {
    const task = await this.load(taskId);
    const isDelegator = task.offer.delegatorId === userId;
    const isCollaborator = task.applications.some((a) => a.collaboratorId === userId);
    if (!isDelegator && !isCollaborator) throw new ForbiddenException('Vous ne participez pas à cette tâche');
    this.assertStatus(task, ['IN_PROGRESS', 'DELIVERED'], 'ouvrir un litige');

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: { status: 'DISPUTED', disputeReason: dto.reason },
    });
    // On prévient l'autre partie
    const others = isDelegator ? task.applications.map((a) => a.collaboratorId) : [task.offer.delegatorId];
    for (const id of others) {
      await notify(this.prisma, id, 'TASK_DISPUTED', `Un litige est ouvert sur « ${task.name} »`, `/tracking`);
    }
    return updated;
  }

  // ---------- Admin : trancher un litige ----------
  async resolve(taskId: number, dto: ResolveDisputeDto) {
    const task = await this.load(taskId);
    this.assertStatus(task, ['DISPUTED'], 'résoudre le litige');

    // Parties à prévenir : le délégueur et les collaborateurs confirmés
    const parties = [task.offer.delegatorId, ...task.applications.map((a) => a.collaboratorId)];
    const note = dto.note ? ` Note de l'administrateur : ${dto.note}` : '';

    return this.prisma.$transaction(async (tx) => {
      let updated;
      let message: string;

      if (dto.decision === 'FAVOR_COLLABORATOR') {
        // Livraison reconnue : tâche validée et séquestre versé
        updated = await tx.task.update({ where: { id: taskId }, data: { status: 'VALIDATED', validatedAt: new Date() } });
        await tx.payment.updateMany({ where: { taskId, status: 'ESCROW' }, data: { status: 'PAID', paidAt: new Date() } });
        message = `Litige résolu en faveur du collaborateur sur « ${task.name} » : tâche validée, paiement libéré.`;
      } else if (dto.decision === 'FAVOR_DELEGATOR') {
        // Litige donné au délégueur : tâche annulée, séquestre non versé
        updated = await tx.task.update({ where: { id: taskId }, data: { status: 'CANCELLED' } });
        await tx.payment.updateMany({ where: { taskId, status: 'ESCROW' }, data: { status: 'PENDING' } });
        message = `Litige résolu en faveur du délégueur sur « ${task.name} » : tâche annulée, paiement non versé.`;
      } else {
        // Reprise du travail : retour à "En cours"
        updated = await tx.task.update({ where: { id: taskId }, data: { status: 'IN_PROGRESS' } });
        message = `Litige clos sur « ${task.name} » : le travail reprend.`;
      }

      // Notification des deux parties
      for (const id of parties) {
        await notify(tx, id, 'DISPUTE_RESOLVED', message + note, '/tracking');
      }
      return updated;
    });
  }
}
