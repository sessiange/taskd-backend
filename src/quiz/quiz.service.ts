// Service des quiz de qualification d'une tâche
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SaveQuizDto, SubmitQuizDto } from './dto/quiz.dto.js';

@Injectable()
export class QuizService {
  constructor(private readonly prisma: PrismaService) {}

  // Charge la tâche et indique si l'utilisateur en est le propriétaire
  private async getTask(userId: number, taskId: number) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, status: true, offer: { select: { delegatorId: true } } },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');
    return { task, isOwner: task.offer.delegatorId === userId };
  }

  // Crée ou remplace le quiz (propriétaire, tant que personne n'a passé le quiz)
  async save(userId: number, taskId: number, dto: SaveQuizDto) {
    const { isOwner } = await this.getTask(userId, taskId);
    if (!isOwner) throw new ForbiddenException('Réservé au délégueur de cette tâche');

    // Chaque question : exactement une bonne réponse
    for (const q of dto.questions) {
      if (q.options.filter((o) => o.isCorrect).length !== 1) {
        throw new BadRequestException(`La question « ${q.statement} » doit avoir exactement une bonne réponse`);
      }
    }

    // Remplacer un quiz déjà passé fausserait les scores
    const existing = await this.prisma.quiz.findUnique({ where: { taskId }, include: { _count: { select: { attempts: true } } } });
    if (existing && existing._count.attempts > 0) throw new ConflictException('Ce quiz a déjà été passé, il ne peut plus être modifié');

    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.deleteMany({ where: { taskId } }); // supprime l'ancien (questions et options en cascade)
      await tx.quiz.create({
        data: {
          taskId,
          title: dto.title,
          questions: {
            create: dto.questions.map((q) => ({
              statement: q.statement,
              duration: q.duration,
              options: { create: q.options.map((o) => ({ title: o.title, isCorrect: o.isCorrect })) },
            })),
          },
        },
      });
    });
    return this.get(userId, taskId);
  }

  // Lit le quiz : le propriétaire voit les bonnes réponses, les autres non
  async get(userId: number, taskId: number) {
    const { task, isOwner } = await this.getTask(userId, taskId);
    if (!isOwner && task.status === 'DRAFT') throw new NotFoundException('Quiz introuvable');

    const quiz = await this.prisma.quiz.findUnique({
      where: { taskId },
      include: { questions: { orderBy: { id: 'asc' }, include: { options: { orderBy: { id: 'asc' } } } } },
    });
    if (!quiz) throw new NotFoundException('Cette tâche n\'a pas de quiz');

    // A-t-il déjà passé le quiz ?
    const attempt = await this.prisma.quizAttempt.findFirst({
      where: { quizId: quiz.id, collaboratorId: userId },
      select: { score: true },
    });

    return {
      id: quiz.id,
      title: quiz.title,
      alreadyAttempted: !!attempt,
      myScore: attempt?.score ?? null,
      questions: quiz.questions.map((q) => ({
        id: q.id,
        statement: q.statement,
        duration: q.duration,
        // La bonne réponse n'est révélée qu'au propriétaire
        options: q.options.map((o) => (isOwner ? { id: o.id, title: o.title, isCorrect: o.isCorrect } : { id: o.id, title: o.title })),
      })),
    };
  }

  // Le collaborateur envoie ses réponses : score en pourcentage (une seule tentative)
  async submit(userId: number, taskId: number, dto: SubmitQuizDto) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { taskId },
      include: { questions: { include: { options: true } } },
    });
    if (!quiz) throw new NotFoundException('Quiz introuvable');

    if (await this.prisma.quizAttempt.findFirst({ where: { quizId: quiz.id, collaboratorId: userId } })) {
      throw new ConflictException('Vous avez déjà passé ce quiz');
    }

    // Une seule réponse par question, et l'option doit appartenir à la question
    const chosen = new Map<number, number>(); // questionId -> optionId
    for (const a of dto.answers) {
      const question = quiz.questions.find((q) => q.id === a.questionId);
      if (!question || !question.options.some((o) => o.id === a.optionId)) {
        throw new BadRequestException('Réponse invalide pour ce quiz');
      }
      if (chosen.has(a.questionId)) throw new BadRequestException('Une seule réponse par question');
      chosen.set(a.questionId, a.optionId);
    }

    // Calcul du score : bonnes réponses / nombre de questions (sans réponse = faux)
    let correct = 0;
    for (const q of quiz.questions) {
      const picked = q.options.find((o) => o.id === chosen.get(q.id));
      if (picked?.isCorrect) correct += 1;
    }
    const total = quiz.questions.length;
    const score = Math.round((correct / total) * 100);

    await this.prisma.quizAttempt.create({
      data: {
        quizId: quiz.id,
        collaboratorId: userId,
        submittedAt: new Date(),
        score,
        answers: { connect: [...chosen.values()].map((id) => ({ id })) },
      },
    });
    return { score, correct, total };
  }

  // Résultats de tous les candidats (propriétaire)
  async attempts(userId: number, taskId: number) {
    const { isOwner } = await this.getTask(userId, taskId);
    if (!isOwner) throw new ForbiddenException('Réservé au délégueur de cette tâche');
    const quiz = await this.prisma.quiz.findUnique({ where: { taskId }, select: { id: true } });
    if (!quiz) throw new NotFoundException('Cette tâche n\'a pas de quiz');

    return this.prisma.quizAttempt.findMany({
      where: { quizId: quiz.id },
      orderBy: { score: 'desc' },
      select: {
        id: true, score: true, submittedAt: true,
        collaborator: { select: { user: { select: { id: true, firstName: true, lastName: true } } } },
      },
    });
  }
}
