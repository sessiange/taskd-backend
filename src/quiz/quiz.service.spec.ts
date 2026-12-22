// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
// Classe testée
import { QuizService } from './quiz.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Quiz fictif de deux questions, avec une seule bonne réponse chacune (10 et 21)
function storedQuiz() {
  return {
    id: 9,
    title: 'Qualification',
    questions: [
      { id: 1, statement: 'Q1', duration: 30, options: [{ id: 10, title: 'A', isCorrect: true }, { id: 11, title: 'B', isCorrect: false }] },
      { id: 2, statement: 'Q2', duration: 30, options: [{ id: 20, title: 'C', isCorrect: false }, { id: 21, title: 'D', isCorrect: true }] },
    ],
  };
}

// Données valides pour enregistrer un quiz
function validDto() {
  return {
    title: 'Qualification',
    questions: [
      { statement: 'Q1', duration: 30, options: [{ title: 'A', isCorrect: true }, { title: 'B', isCorrect: false }] },
    ],
  };
}

// Crée un service neuf avec une fausse base de données (le délégueur est l'utilisateur 1)
function setup() {
  const prisma = {
    task: { findUnique: vi.fn().mockResolvedValue({ id: 5, status: 'OPEN', offer: { delegatorId: 1 } }) },
    quiz: {
      findUnique: vi.fn().mockResolvedValue(storedQuiz()),
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
    quizAttempt: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 70 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    $transaction: vi.fn(),
  };
  // Fausse transaction : la fonction reçoit la fausse base
  prisma.$transaction.mockImplementation((fn: (db: unknown) => unknown) => fn(prisma));
  const service = new QuizService(prisma as never);
  return { service, prisma };
}

// Enregistrer le quiz
describe('US-09 QuizService.save', () => {
  it('Given an unknown task, When saving the quiz, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(null);

    const result = service.save(1, 5, validDto() as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a user who is not the delegator, When saving the quiz, Then access is forbidden', async () => {
    const { service } = setup();

    const result = service.save(99, 5, validDto() as never);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a question without correct answer, When saving the quiz, Then the request is rejected', async () => {
    const { service } = setup();
    const dto = validDto();
    dto.questions[0]!.options = [{ title: 'A', isCorrect: false }, { title: 'B', isCorrect: false }];

    const result = service.save(1, 5, dto as never);

    await expect(result).rejects.toThrow('doit avoir exactement une bonne réponse');
  });

  it('Given a question with two correct answers, When saving the quiz, Then the request is rejected', async () => {
    const { service } = setup();
    const dto = validDto();
    dto.questions[0]!.options = [{ title: 'A', isCorrect: true }, { title: 'B', isCorrect: true }];

    const result = service.save(1, 5, dto as never);

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given a quiz already attempted, When saving the quiz, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValue({ id: 9, _count: { attempts: 2 } });

    const result = service.save(1, 5, validDto() as never);

    await expect(result).rejects.toThrow('Ce quiz a déjà été passé');
  });

  it('Given an existing quiz nobody attempted, When saving the quiz, Then it is replaced', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValueOnce({ id: 9, _count: { attempts: 0 } });

    await service.save(1, 5, validDto() as never);

    expect(prisma.quiz.deleteMany).toHaveBeenCalledWith({ where: { taskId: 5 } });
  });

  it('Given a valid quiz, When saving it, Then questions and options are created with the quiz', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValueOnce(null);

    await service.save(1, 5, validDto() as never);

    expect(prisma.quiz.create).toHaveBeenCalledWith({
      data: {
        taskId: 5,
        title: 'Qualification',
        questions: {
          create: [{
            statement: 'Q1',
            duration: 30,
            options: { create: [{ title: 'A', isCorrect: true }, { title: 'B', isCorrect: false }] },
          }],
        },
      },
    });
  });

  it('Given an invalid quiz, When saving it, Then no transaction is started', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValue({ id: 9, _count: { attempts: 2 } });

    await service.save(1, 5, validDto() as never).catch(() => undefined);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('Given a saved quiz, When saving ends, Then the quiz is returned as the owner sees it', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValueOnce(null);

    const result = await service.save(1, 5, validDto() as never);

    expect(result).toMatchObject({ id: 9, title: 'Qualification' });
  });
});

// Lire le quiz
describe('US-09 QuizService.get', () => {
  it('Given a draft task, When another user reads the quiz, Then it is hidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue({ id: 5, status: 'DRAFT', offer: { delegatorId: 1 } });

    const result = service.get(99, 5);

    await expect(result).rejects.toThrow('Quiz introuvable');
  });

  it('Given a draft task, When the owner reads the quiz, Then it is returned', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue({ id: 5, status: 'DRAFT', offer: { delegatorId: 1 } });

    const result = await service.get(1, 5);

    expect(result.id).toBe(9);
  });

  it('Given a task without quiz, When reading it, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValue(null);

    const result = service.get(1, 5);

    await expect(result).rejects.toThrow("Cette tâche n'a pas de quiz");
  });

  it('Given the owner, When reading the quiz, Then correct answers are revealed', async () => {
    const { service } = setup();

    const result = await service.get(1, 5);

    expect(result.questions[0]?.options).toEqual([
      { id: 10, title: 'A', isCorrect: true },
      { id: 11, title: 'B', isCorrect: false },
    ]);
  });

  it('Given a collaborator, When reading the quiz, Then correct answers are hidden', async () => {
    const { service } = setup();

    const result = await service.get(7, 5);

    expect(result.questions[0]?.options).toEqual([{ id: 10, title: 'A' }, { id: 11, title: 'B' }]);
  });

  it('Given a collaborator who never attempted, When reading the quiz, Then no score is shown', async () => {
    const { service } = setup();

    const result = await service.get(7, 5);

    expect(result).toMatchObject({ alreadyAttempted: false, myScore: null });
  });

  it('Given a collaborator who attempted, When reading the quiz, Then the score is shown', async () => {
    const { service, prisma } = setup();
    prisma.quizAttempt.findFirst.mockResolvedValue({ score: 50 });

    const result = await service.get(7, 5);

    expect(result).toMatchObject({ alreadyAttempted: true, myScore: 50 });
  });

  it('Given a score of zero, When reading the quiz, Then zero is kept and not replaced by null', async () => {
    const { service, prisma } = setup();
    prisma.quizAttempt.findFirst.mockResolvedValue({ score: 0 });

    const result = await service.get(7, 5);

    expect(result.myScore).toBe(0);
  });

  it('Given a quiz, When reading it, Then the attempt of the reader is searched', async () => {
    const { service, prisma } = setup();

    await service.get(7, 5);

    expect(prisma.quizAttempt.findFirst).toHaveBeenCalledWith({
      where: { quizId: 9, collaboratorId: 7 },
      select: { score: true },
    });
  });
});

// Passer le quiz
describe('US-09 QuizService.submit', () => {
  it('Given a task without quiz, When submitting, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValue(null);

    const result = service.submit(7, 5, { answers: [] } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given an earlier attempt, When submitting again, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.quizAttempt.findFirst.mockResolvedValue({ id: 1 });

    const result = service.submit(7, 5, { answers: [] } as never);

    await expect(result).rejects.toThrow('Vous avez déjà passé ce quiz');
  });

  it('Given an answer to an unknown question, When submitting, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.submit(7, 5, { answers: [{ questionId: 99, optionId: 10 }] } as never);

    await expect(result).rejects.toThrow('Réponse invalide pour ce quiz');
  });

  it('Given an option of another question, When submitting, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.submit(7, 5, { answers: [{ questionId: 1, optionId: 20 }] } as never);

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given two answers to the same question, When submitting, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.submit(7, 5, { answers: [{ questionId: 1, optionId: 10 }, { questionId: 1, optionId: 11 }] } as never);

    await expect(result).rejects.toThrow('Une seule réponse par question');
  });

  it('Given only correct answers, When submitting, Then the score is one hundred', async () => {
    const { service } = setup();

    const result = await service.submit(7, 5, { answers: [{ questionId: 1, optionId: 10 }, { questionId: 2, optionId: 21 }] } as never);

    expect(result).toEqual({ score: 100, correct: 2, total: 2 });
  });

  it('Given one correct answer out of two, When submitting, Then the score is fifty', async () => {
    const { service } = setup();

    const result = await service.submit(7, 5, { answers: [{ questionId: 1, optionId: 10 }, { questionId: 2, optionId: 20 }] } as never);

    expect(result).toEqual({ score: 50, correct: 1, total: 2 });
  });

  it('Given a question left unanswered, When submitting, Then it counts as wrong', async () => {
    const { service } = setup();

    const result = await service.submit(7, 5, { answers: [{ questionId: 1, optionId: 10 }] } as never);

    expect(result.correct).toBe(1);
  });

  it('Given no answer at all, When submitting, Then the score is zero', async () => {
    const { service } = setup();

    const result = await service.submit(7, 5, { answers: [] } as never);

    expect(result.score).toBe(0);
  });

  it('Given one correct answer out of three, When submitting, Then the score is rounded to 33', async () => {
    const { service, prisma } = setup();
    const quiz = storedQuiz();
    quiz.questions.push({ id: 3, statement: 'Q3', duration: 30, options: [{ id: 30, title: 'E', isCorrect: true }] });
    prisma.quiz.findUnique.mockResolvedValue(quiz);

    const result = await service.submit(7, 5, { answers: [{ questionId: 1, optionId: 10 }] } as never);

    expect(result.score).toBe(33);
  });

  it('Given valid answers, When submitting, Then the attempt is saved with the score and chosen options', async () => {
    const { service, prisma } = setup();

    await service.submit(7, 5, { answers: [{ questionId: 1, optionId: 10 }, { questionId: 2, optionId: 20 }] } as never);

    expect(prisma.quizAttempt.create).toHaveBeenCalledWith({
      data: {
        quizId: 9,
        collaboratorId: 7,
        submittedAt: expect.any(Date),
        score: 50,
        answers: { connect: [{ id: 10 }, { id: 20 }] },
      },
    });
  });
});

// Résultats des candidats
describe('US-09 QuizService.attempts', () => {
  it('Given a user who is not the delegator, When listing attempts, Then access is forbidden', async () => {
    const { service } = setup();

    const result = service.attempts(99, 5);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a task without quiz, When listing attempts, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.quiz.findUnique.mockResolvedValue(null);

    const result = service.attempts(1, 5);

    await expect(result).rejects.toThrow("Cette tâche n'a pas de quiz");
  });

  it('Given a quiz, When listing attempts, Then the best score comes first', async () => {
    const { service, prisma } = setup();

    await service.attempts(1, 5);

    expect(prisma.quizAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { quizId: 9 }, orderBy: { score: 'desc' } }),
    );
  });

  it('Given attempts, When listing them, Then the rows are returned', async () => {
    const { service, prisma } = setup();
    prisma.quizAttempt.findMany.mockResolvedValue([{ id: 1, score: 80 }]);

    const result = await service.attempts(1, 5);

    expect(result).toEqual([{ id: 1, score: 80 }]);
  });
});
