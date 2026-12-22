// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AnswerDto, QuizOptionDto, QuizQuestionDto, SaveQuizDto, SubmitQuizDto } from './quiz.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Deux options dont une bonne
const options = [{ title: 'A', isCorrect: true }, { title: 'B', isCorrect: false }];
// Question valide
const question = { statement: 'Q1', duration: 30, options };

// Règles de QuizOptionDto
describe('US-09 QuizOptionDto', () => {
  it('Given a title and a flag, When validating, Then no field is rejected', async () => {
    const payload = { title: 'A', isCorrect: true };

    const fields = await invalidFields(QuizOptionDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a blank title, When validating, Then title is rejected', async () => {
    const payload = { title: ' ', isCorrect: true };

    const fields = await invalidFields(QuizOptionDto, payload);

    expect(fields).toEqual(['title']);
  });

  it('Given a title of 201 characters, When validating, Then title is rejected', async () => {
    const payload = { title: 'a'.repeat(201), isCorrect: true };

    const fields = await invalidFields(QuizOptionDto, payload);

    expect(fields).toEqual(['title']);
  });

  it('Given a flag sent as a text, When validating, Then isCorrect is rejected', async () => {
    const payload = { title: 'A', isCorrect: 'true' };

    const fields = await invalidFields(QuizOptionDto, payload);

    expect(fields).toEqual(['isCorrect']);
  });
});

// Règles de QuizQuestionDto
describe('US-09 QuizQuestionDto', () => {
  it('Given a complete question, When validating, Then no field is rejected', async () => {
    const payload = question;

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a duration of 5 seconds, When validating, Then no field is rejected', async () => {
    const payload = { ...question, duration: 5 };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a duration of 4 seconds, When validating, Then duration is rejected', async () => {
    const payload = { ...question, duration: 4 };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual(['duration']);
  });

  it('Given a duration of 600 seconds, When validating, Then no field is rejected', async () => {
    const payload = { ...question, duration: 600 };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a duration of 601 seconds, When validating, Then duration is rejected', async () => {
    const payload = { ...question, duration: 601 };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual(['duration']);
  });

  it('Given a statement of 501 characters, When validating, Then statement is rejected', async () => {
    const payload = { ...question, statement: 'a'.repeat(501) };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual(['statement']);
  });

  it('Given a single option, When validating, Then options is rejected', async () => {
    const payload = { ...question, options: [options[0]] };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual(['options']);
  });

  it('Given seven options, When validating, Then options is rejected', async () => {
    const payload = { ...question, options: Array.from({ length: 7 }, () => options[0]) };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual(['options']);
  });

  it('Given six options, When validating, Then no field is rejected', async () => {
    const payload = { ...question, options: Array.from({ length: 6 }, () => options[0]) };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an invalid option inside, When validating, Then options is rejected', async () => {
    const payload = { ...question, options: [options[0], { title: '', isCorrect: false }] };

    const fields = await invalidFields(QuizQuestionDto, payload);

    expect(fields).toEqual(['options']);
  });
});

// Règles de SaveQuizDto
describe('US-09 SaveQuizDto', () => {
  it('Given a title and one question, When validating, Then no field is rejected', async () => {
    const payload = { title: 'Qualification', questions: [question] };

    const fields = await invalidFields(SaveQuizDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a blank title, When validating, Then title is rejected', async () => {
    const payload = { title: ' ', questions: [question] };

    const fields = await invalidFields(SaveQuizDto, payload);

    expect(fields).toEqual(['title']);
  });

  it('Given no question, When validating, Then questions is rejected', async () => {
    const payload = { title: 'Qualification', questions: [] };

    const fields = await invalidFields(SaveQuizDto, payload);

    expect(fields).toEqual(['questions']);
  });

  it('Given 31 questions, When validating, Then questions is rejected', async () => {
    const payload = { title: 'Qualification', questions: Array.from({ length: 31 }, () => question) };

    const fields = await invalidFields(SaveQuizDto, payload);

    expect(fields).toEqual(['questions']);
  });

  it('Given an invalid question inside, When validating, Then questions is rejected', async () => {
    const payload = { title: 'Qualification', questions: [{ ...question, duration: 1 }] };

    const fields = await invalidFields(SaveQuizDto, payload);

    expect(fields).toEqual(['questions']);
  });
});

// Règles de AnswerDto
describe('US-09 AnswerDto', () => {
  it('Given a question and an option, When validating, Then no field is rejected', async () => {
    const payload = { questionId: 1, optionId: 2 };

    const fields = await invalidFields(AnswerDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an option sent as a text, When validating, Then optionId is rejected', async () => {
    const payload = { questionId: 1, optionId: '2' };

    const fields = await invalidFields(AnswerDto, payload);

    expect(fields).toEqual(['optionId']);
  });

  it('Given no question, When validating, Then questionId is rejected', async () => {
    const payload = { optionId: 2 };

    const fields = await invalidFields(AnswerDto, payload);

    expect(fields).toEqual(['questionId']);
  });
});

// Règles de SubmitQuizDto
describe('US-09 SubmitQuizDto', () => {
  it('Given no answer, When validating, Then no field is rejected', async () => {
    const payload = { answers: [] };

    const fields = await invalidFields(SubmitQuizDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given one answer, When validating, Then no field is rejected', async () => {
    const payload = { answers: [{ questionId: 1, optionId: 2 }] };

    const fields = await invalidFields(SubmitQuizDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given 31 answers, When validating, Then answers is rejected', async () => {
    const payload = { answers: Array.from({ length: 31 }, (_, i) => ({ questionId: i, optionId: 1 })) };

    const fields = await invalidFields(SubmitQuizDto, payload);

    expect(fields).toEqual(['answers']);
  });

  it('Given an invalid answer inside, When validating, Then answers is rejected', async () => {
    const payload = { answers: [{ questionId: 'a', optionId: 1 }] };

    const fields = await invalidFields(SubmitQuizDto, payload);

    expect(fields).toEqual(['answers']);
  });

  it('Given no answers list, When validating, Then answers is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(SubmitQuizDto, payload);

    expect(fields).toEqual(['answers']);
  });
});
