// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RequiredLevel } from '@prisma/client';
import { CreateTaskDto, ListTasksDto, UpdateTaskDto } from './task.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Un niveau requis existant, pris dans l'enum Prisma
const aLevel = Object.values(RequiredLevel)[0];
// Tâche valide (brouillon minimal)
const valid = { name: 'Landing', description: 'A landing page', deadline: '2030-12-31' };

// Règles de CreateTaskDto
describe('US-07 CreateTaskDto', () => {
  it('Given only the required fields, When validating, Then no field is rejected', async () => {
    const payload = valid;

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given every optional field, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, minBudget: 100, maxBudget: 500, requiredLevel: aLevel, placesCount: 2, skillIds: [1, 2] };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a deadline with a time, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, deadline: '2030-12-31T18:00:00Z' };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a deadline that is not a date, When validating, Then deadline is rejected', async () => {
    const payload = { ...valid, deadline: 'tomorrow' };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['deadline']);
  });

  it('Given a blank name, When validating, Then name is rejected', async () => {
    const payload = { ...valid, name: ' ' };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given a description of 5001 characters, When validating, Then description is rejected', async () => {
    const payload = { ...valid, description: 'a'.repeat(5001) };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['description']);
  });

  it('Given a negative budget, When validating, Then minBudget is rejected', async () => {
    const payload = { ...valid, minBudget: -1 };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['minBudget']);
  });

  it('Given an unknown required level, When validating, Then requiredLevel is rejected', async () => {
    const payload = { ...valid, requiredLevel: 'GOD' };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['requiredLevel']);
  });

  it('Given zero places, When validating, Then placesCount is rejected', async () => {
    const payload = { ...valid, placesCount: 0 };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['placesCount']);
  });

  it('Given 100 places, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, placesCount: 100 };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given 101 places, When validating, Then placesCount is rejected', async () => {
    const payload = { ...valid, placesCount: 101 };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['placesCount']);
  });

  it('Given the same skill twice, When validating, Then skillIds is rejected', async () => {
    const payload = { ...valid, skillIds: [1, 1] };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['skillIds']);
  });

  it('Given 21 skills, When validating, Then skillIds is rejected', async () => {
    const payload = { ...valid, skillIds: Array.from({ length: 21 }, (_, i) => i) };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['skillIds']);
  });

  it('Given a skill id that is not a number, When validating, Then skillIds is rejected', async () => {
    const payload = { ...valid, skillIds: ['a'] };

    const fields = await invalidFields(CreateTaskDto, payload);

    expect(fields).toEqual(['skillIds']);
  });
});

// Règles de UpdateTaskDto
describe('US-07 UpdateTaskDto', () => {
  it('Given no change at all, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(UpdateTaskDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a deadline that is not a date, When validating, Then deadline is rejected', async () => {
    const payload = { deadline: 'soon' };

    const fields = await invalidFields(UpdateTaskDto, payload);

    expect(fields).toEqual(['deadline']);
  });

  it('Given a blank description, When validating, Then description is rejected', async () => {
    const payload = { description: ' ' };

    const fields = await invalidFields(UpdateTaskDto, payload);

    expect(fields).toEqual(['description']);
  });

  it('Given a new valid name, When validating, Then no field is rejected', async () => {
    const payload = { name: 'New name' };

    const fields = await invalidFields(UpdateTaskDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given zero places, When validating, Then placesCount is rejected', async () => {
    const payload = { placesCount: 0 };

    const fields = await invalidFields(UpdateTaskDto, payload);

    expect(fields).toEqual(['placesCount']);
  });
});

// Règles de ListTasksDto
describe('US-08 ListTasksDto', () => {
  it('Given no filter, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ListTasksDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a known level, When validating, Then no field is rejected', async () => {
    const payload = { level: aLevel };

    const fields = await invalidFields(ListTasksDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an unknown level, When validating, Then level is rejected', async () => {
    const payload = { level: 'GOD' };

    const fields = await invalidFields(ListTasksDto, payload);

    expect(fields).toEqual(['level']);
  });

  it('Given the sort by deadline, When validating, Then no field is rejected', async () => {
    const payload = { sort: 'deadline' };

    const fields = await invalidFields(ListTasksDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an unknown sort, When validating, Then sort is rejected', async () => {
    const payload = { sort: 'random' };

    const fields = await invalidFields(ListTasksDto, payload);

    expect(fields).toEqual(['sort']);
  });

  it('Given a skill id that is not a number, When validating, Then skillId is rejected', async () => {
    const payload = { skillId: 'abc' };

    const fields = await invalidFields(ListTasksDto, payload);

    expect(fields).toEqual(['skillId']);
  });

  it('Given a negative minimum budget in the query, When validating, Then minBudget is rejected', async () => {
    const payload = { minBudget: '-5' };

    const fields = await invalidFields(ListTasksDto, payload);

    expect(fields).toEqual(['minBudget']);
  });

  it('Given the text 3 as skill id, When converting the payload, Then the skill id is the number 3', () => {
    const payload = { skillId: '3' };

    const instance = plainToInstance(ListTasksDto, payload);

    expect(instance.skillId).toBe(3);
  });

  it('Given the text 100 as minimum budget, When converting the payload, Then the budget is the number 100', () => {
    const payload = { minBudget: '100' };

    const instance = plainToInstance(ListTasksDto, payload);

    expect(instance.minBudget).toBe(100);
  });

  it('Given the text 900 as maximum budget, When converting the payload, Then the budget is the number 900', () => {
    const payload = { maxBudget: '900' };

    const instance = plainToInstance(ListTasksDto, payload);

    expect(instance.maxBudget).toBe(900);
  });
});
