// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SendMessageDto } from './message.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Message valide
const valid = { receiverId: 2, content: 'Hello' };

// Règles de SendMessageDto
describe('US-11 SendMessageDto', () => {
  it('Given a receiver and a content, When validating, Then no field is rejected', async () => {
    const payload = valid;

    const fields = await invalidFields(SendMessageDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a task linked to the message, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, taskId: 5 };

    const fields = await invalidFields(SendMessageDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a receiver sent as a text, When validating, Then receiverId is rejected', async () => {
    const payload = { ...valid, receiverId: '2' };

    const fields = await invalidFields(SendMessageDto, payload);

    expect(fields).toEqual(['receiverId']);
  });

  it('Given a blank content, When validating, Then content is rejected', async () => {
    const payload = { ...valid, content: '   ' };

    const fields = await invalidFields(SendMessageDto, payload);

    expect(fields).toEqual(['content']);
  });

  it('Given a content of 2000 characters, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, content: 'a'.repeat(2000) };

    const fields = await invalidFields(SendMessageDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a content of 2001 characters, When validating, Then content is rejected', async () => {
    const payload = { ...valid, content: 'a'.repeat(2001) };

    const fields = await invalidFields(SendMessageDto, payload);

    expect(fields).toEqual(['content']);
  });

  it('Given a task id that is not a number, When validating, Then taskId is rejected', async () => {
    const payload = { ...valid, taskId: 'x' };

    const fields = await invalidFields(SendMessageDto, payload);

    expect(fields).toEqual(['taskId']);
  });

  it('Given a content with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { ...valid, content: '  Hi  ' };

    const instance = plainToInstance(SendMessageDto, payload);

    expect(instance.content).toBe('Hi');
  });
});
