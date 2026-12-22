// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { OFFER_STATUSES } from '../../common/offer-status.js';
import { CreateOfferDto, ListOffersDto, UpdateOfferDto } from './offer.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Offre valide
const valid = { name: 'Site vitrine', minBudget: 1000, maxBudget: 5000 };

// Règles de CreateOfferDto
describe('US-06 CreateOfferDto', () => {
  it('Given a name and a budget range, When validating, Then no field is rejected', async () => {
    const payload = valid;

    const fields = await invalidFields(CreateOfferDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a description, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, description: 'Details' };

    const fields = await invalidFields(CreateOfferDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given no name, When validating, Then name is rejected', async () => {
    const payload = { minBudget: 1, maxBudget: 2 };

    const fields = await invalidFields(CreateOfferDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given a name of 121 characters, When validating, Then name is rejected', async () => {
    const payload = { ...valid, name: 'a'.repeat(121) };

    const fields = await invalidFields(CreateOfferDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given a negative minimum budget, When validating, Then minBudget is rejected', async () => {
    const payload = { ...valid, minBudget: -1 };

    const fields = await invalidFields(CreateOfferDto, payload);

    expect(fields).toEqual(['minBudget']);
  });

  it('Given a maximum budget with decimals, When validating, Then maxBudget is rejected', async () => {
    const payload = { ...valid, maxBudget: 10.5 };

    const fields = await invalidFields(CreateOfferDto, payload);

    expect(fields).toEqual(['maxBudget']);
  });

  it('Given a description of 2001 characters, When validating, Then description is rejected', async () => {
    const payload = { ...valid, description: 'a'.repeat(2001) };

    const fields = await invalidFields(CreateOfferDto, payload);

    expect(fields).toEqual(['description']);
  });
});

// Règles de UpdateOfferDto
describe('US-06 UpdateOfferDto', () => {
  it('Given no change at all, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(UpdateOfferDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a blank name, When validating, Then name is rejected', async () => {
    const payload = { name: '   ' };

    const fields = await invalidFields(UpdateOfferDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given a negative minimum budget, When validating, Then minBudget is rejected', async () => {
    const payload = { minBudget: -1 };

    const fields = await invalidFields(UpdateOfferDto, payload);

    expect(fields).toEqual(['minBudget']);
  });

  it('Given a new budget range, When validating, Then no field is rejected', async () => {
    const payload = { minBudget: 10, maxBudget: 20 };

    const fields = await invalidFields(UpdateOfferDto, payload);

    expect(fields).toEqual([]);
  });
});

// Règles de ListOffersDto
describe('US-06 ListOffersDto', () => {
  it('Given no filter, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ListOffersDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a known derived status, When validating, Then no field is rejected', async () => {
    const payload = { status: OFFER_STATUSES[0] };

    const fields = await invalidFields(ListOffersDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an unknown status, When validating, Then status is rejected', async () => {
    const payload = { status: 'NOPE' };

    const fields = await invalidFields(ListOffersDto, payload);

    expect(fields).toEqual(['status']);
  });

  it('Given the sort by name, When validating, Then no field is rejected', async () => {
    const payload = { sort: 'name' };

    const fields = await invalidFields(ListOffersDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an unknown sort, When validating, Then sort is rejected', async () => {
    const payload = { sort: 'random' };

    const fields = await invalidFields(ListOffersDto, payload);

    expect(fields).toEqual(['sort']);
  });

  it('Given a search text with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { q: '  site  ' };

    const instance = plainToInstance(ListOffersDto, payload);

    expect(instance.q).toBe('site');
  });
});
