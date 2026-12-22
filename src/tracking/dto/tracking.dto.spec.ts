// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { TaskStatus } from '@prisma/client';
import { DISPUTE_DECISIONS, DisputeDto, ListTrackingDto, ProgressDto, ResolveDisputeDto } from './tracking.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Un statut de tâche existant, pris dans l'enum Prisma
const aStatus = Object.values(TaskStatus)[0];

// Règles de ProgressDto
describe('US-10 ProgressDto', () => {
  it('Given a progress of zero, When validating, Then no field is rejected', async () => {
    const payload = { progress: 0 };

    const fields = await invalidFields(ProgressDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a progress of 100, When validating, Then no field is rejected', async () => {
    const payload = { progress: 100 };

    const fields = await invalidFields(ProgressDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a negative progress, When validating, Then progress is rejected', async () => {
    const payload = { progress: -1 };

    const fields = await invalidFields(ProgressDto, payload);

    expect(fields).toEqual(['progress']);
  });

  it('Given a progress of 101, When validating, Then progress is rejected', async () => {
    const payload = { progress: 101 };

    const fields = await invalidFields(ProgressDto, payload);

    expect(fields).toEqual(['progress']);
  });

  it('Given a progress with decimals, When validating, Then progress is rejected', async () => {
    const payload = { progress: 50.5 };

    const fields = await invalidFields(ProgressDto, payload);

    expect(fields).toEqual(['progress']);
  });

  it('Given no progress, When validating, Then progress is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ProgressDto, payload);

    expect(fields).toEqual(['progress']);
  });
});

// Règles de DisputeDto
describe('US-10 DisputeDto', () => {
  it('Given a reason, When validating, Then no field is rejected', async () => {
    const payload = { reason: 'Work is late' };

    const fields = await invalidFields(DisputeDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a blank reason, When validating, Then reason is rejected', async () => {
    const payload = { reason: '   ' };

    const fields = await invalidFields(DisputeDto, payload);

    expect(fields).toEqual(['reason']);
  });

  it('Given a reason of 1001 characters, When validating, Then reason is rejected', async () => {
    const payload = { reason: 'a'.repeat(1001) };

    const fields = await invalidFields(DisputeDto, payload);

    expect(fields).toEqual(['reason']);
  });
});

// Règles de ResolveDisputeDto
describe('US-10 ResolveDisputeDto', () => {
  it('Given the decision for the collaborator, When validating, Then no field is rejected', async () => {
    const payload = { decision: 'FAVOR_COLLABORATOR' };

    const fields = await invalidFields(ResolveDisputeDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given the decision for the delegator, When validating, Then no field is rejected', async () => {
    const payload = { decision: 'FAVOR_DELEGATOR' };

    const fields = await invalidFields(ResolveDisputeDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given the decision to resume work, When validating, Then no field is rejected', async () => {
    const payload = { decision: 'RESUME' };

    const fields = await invalidFields(ResolveDisputeDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an unknown decision, When validating, Then decision is rejected', async () => {
    const payload = { decision: 'NOPE' };

    const fields = await invalidFields(ResolveDisputeDto, payload);

    expect(fields).toEqual(['decision']);
  });

  it('Given no decision, When validating, Then decision is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ResolveDisputeDto, payload);

    expect(fields).toEqual(['decision']);
  });

  it('Given a note of 501 characters, When validating, Then note is rejected', async () => {
    const payload = { decision: 'RESUME', note: 'a'.repeat(501) };

    const fields = await invalidFields(ResolveDisputeDto, payload);

    expect(fields).toEqual(['note']);
  });

  it('Given a note, When validating, Then no field is rejected', async () => {
    const payload = { decision: 'RESUME', note: 'Be kind' };

    const fields = await invalidFields(ResolveDisputeDto, payload);

    expect(fields).toEqual([]);
  });
});

// Règles de ListTrackingDto
describe('US-10 ListTrackingDto', () => {
  it('Given no filter, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ListTrackingDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a known status, When validating, Then no field is rejected', async () => {
    const payload = { status: aStatus };

    const fields = await invalidFields(ListTrackingDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an unknown status, When validating, Then status is rejected', async () => {
    const payload = { status: 'NOPE' };

    const fields = await invalidFields(ListTrackingDto, payload);

    expect(fields).toEqual(['status']);
  });
});

// Liste des décisions possibles
describe('US-10 DISPUTE_DECISIONS', () => {
  it('Given the list of decisions, When reading it, Then it holds the three possible outcomes', () => {
    const decisions = DISPUTE_DECISIONS;

    const copy = [...decisions];

    expect(copy).toEqual(['FAVOR_COLLABORATOR', 'FAVOR_DELEGATOR', 'RESUME']);
  });
});
