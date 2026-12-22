// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PublicOffersDto } from './public-offers.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Règles de PublicOffersDto
describe('US-07 PublicOffersDto', () => {
  it('Given no filter, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(PublicOffersDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given the sort by budget, When validating, Then no field is rejected', async () => {
    const payload = { sort: 'budget' };

    const fields = await invalidFields(PublicOffersDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a sort that does not exist, When validating, Then sort is rejected', async () => {
    const payload = { sort: 'name' };

    const fields = await invalidFields(PublicOffersDto, payload);

    expect(fields).toEqual(['sort']);
  });

  it('Given a skill id sent as a text number, When validating, Then no field is rejected', async () => {
    const payload = { skillId: '3' };

    const fields = await invalidFields(PublicOffersDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a skill id that is not a number, When validating, Then skillId is rejected', async () => {
    const payload = { skillId: 'abc' };

    const fields = await invalidFields(PublicOffersDto, payload);

    expect(fields).toEqual(['skillId']);
  });

  it('Given the text 3 as skill id, When converting the payload, Then the skill id is the number 3', () => {
    const payload = { skillId: '3' };

    const instance = plainToInstance(PublicOffersDto, payload);

    expect(instance.skillId).toBe(3);
  });

  it('Given a search text with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { q: '  web  ' };

    const instance = plainToInstance(PublicOffersDto, payload);

    expect(instance.q).toBe('web');
  });
});
