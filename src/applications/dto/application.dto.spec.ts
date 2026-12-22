// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ApplicationStatus } from '@prisma/client';
import { AcceptDto, ApplyDto, ListApplicationsDto, RefuseDto } from './application.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Un statut de candidature existant, pris dans l'enum Prisma
const aStatus = Object.values(ApplicationStatus)[0];

// Règles de ApplyDto
describe('US-09 ApplyDto', () => {
  it('Given no message, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ApplyDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a message of 1000 characters, When validating, Then no field is rejected', async () => {
    const payload = { motivationMessage: 'a'.repeat(1000) };

    const fields = await invalidFields(ApplyDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a message of 1001 characters, When validating, Then motivationMessage is rejected', async () => {
    const payload = { motivationMessage: 'a'.repeat(1001) };

    const fields = await invalidFields(ApplyDto, payload);

    expect(fields).toEqual(['motivationMessage']);
  });

  it('Given a message that is not a text, When validating, Then motivationMessage is rejected', async () => {
    const payload = { motivationMessage: 5 };

    const fields = await invalidFields(ApplyDto, payload);

    expect(fields).toEqual(['motivationMessage']);
  });
});

// Règles de AcceptDto
describe('US-09 AcceptDto', () => {
  it('Given an amount of 5000, When validating, Then no field is rejected', async () => {
    const payload = { agreedAmount: 5000 };

    const fields = await invalidFields(AcceptDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an amount of zero, When validating, Then no field is rejected', async () => {
    const payload = { agreedAmount: 0 };

    const fields = await invalidFields(AcceptDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a negative amount, When validating, Then agreedAmount is rejected', async () => {
    const payload = { agreedAmount: -1 };

    const fields = await invalidFields(AcceptDto, payload);

    expect(fields).toEqual(['agreedAmount']);
  });

  it('Given an amount with decimals, When validating, Then agreedAmount is rejected', async () => {
    const payload = { agreedAmount: 10.5 };

    const fields = await invalidFields(AcceptDto, payload);

    expect(fields).toEqual(['agreedAmount']);
  });

  it('Given no amount, When validating, Then agreedAmount is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(AcceptDto, payload);

    expect(fields).toEqual(['agreedAmount']);
  });
});

// Règles de RefuseDto
describe('US-09 RefuseDto', () => {
  it('Given no reason, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(RefuseDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a reason of 500 characters, When validating, Then no field is rejected', async () => {
    const payload = { reason: 'a'.repeat(500) };

    const fields = await invalidFields(RefuseDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a reason of 501 characters, When validating, Then reason is rejected', async () => {
    const payload = { reason: 'a'.repeat(501) };

    const fields = await invalidFields(RefuseDto, payload);

    expect(fields).toEqual(['reason']);
  });
});

// Règles de ListApplicationsDto
describe('US-09 ListApplicationsDto', () => {
  it('Given no filter, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ListApplicationsDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a known status, When validating, Then no field is rejected', async () => {
    const payload = { status: aStatus };

    const fields = await invalidFields(ListApplicationsDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an unknown status, When validating, Then status is rejected', async () => {
    const payload = { status: 'NOPE' };

    const fields = await invalidFields(ListApplicationsDto, payload);

    expect(fields).toEqual(['status']);
  });

  it('Given page zero, When validating, Then page is rejected', async () => {
    const payload = { page: 0 };

    const fields = await invalidFields(ListApplicationsDto, payload);

    expect(fields).toEqual(['page']);
  });

  it('Given the text 2 as page, When converting the payload, Then the page is the number 2', () => {
    const payload = { page: '2' };

    const instance = plainToInstance(ListApplicationsDto, payload);

    expect(instance.page).toBe(2);
  });
});
