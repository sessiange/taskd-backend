// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateReviewDto } from './review.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Règles de CreateReviewDto
describe('US-12 CreateReviewDto', () => {
  it('Given a rating of 1, When validating, Then no field is rejected', async () => {
    const payload = { rating: 1 };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a rating of 5, When validating, Then no field is rejected', async () => {
    const payload = { rating: 5 };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a rating of 0, When validating, Then rating is rejected', async () => {
    const payload = { rating: 0 };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual(['rating']);
  });

  it('Given a rating of 6, When validating, Then rating is rejected', async () => {
    const payload = { rating: 6 };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual(['rating']);
  });

  it('Given a rating with decimals, When validating, Then rating is rejected', async () => {
    const payload = { rating: 3.5 };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual(['rating']);
  });

  it('Given no rating, When validating, Then rating is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual(['rating']);
  });

  it('Given a comment and a target, When validating, Then no field is rejected', async () => {
    const payload = { rating: 4, comment: 'Great', targetId: 8 };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a comment of 1001 characters, When validating, Then comment is rejected', async () => {
    const payload = { rating: 4, comment: 'a'.repeat(1001) };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual(['comment']);
  });

  it('Given a target sent as a text, When validating, Then targetId is rejected', async () => {
    const payload = { rating: 4, targetId: 'x' };

    const fields = await invalidFields(CreateReviewDto, payload);

    expect(fields).toEqual(['targetId']);
  });

  it('Given a comment with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { rating: 4, comment: '  Nice  ' };

    const instance = plainToInstance(CreateReviewDto, payload);

    expect(instance.comment).toBe('Nice');
  });
});
