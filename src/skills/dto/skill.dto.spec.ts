// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateSkillDto, ListSkillsDto, UpdateSkillDto } from './skill.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Règles de CreateSkillDto
describe('US-05 CreateSkillDto', () => {
  it('Given a name, When validating, Then no field is rejected', async () => {
    const payload = { name: 'Rust' };

    const fields = await invalidFields(CreateSkillDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a blank name, When validating, Then name is rejected', async () => {
    const payload = { name: '   ' };

    const fields = await invalidFields(CreateSkillDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given a name of 61 characters, When validating, Then name is rejected', async () => {
    const payload = { name: 'a'.repeat(61) };

    const fields = await invalidFields(CreateSkillDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given a name with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { name: '  Rust  ' };

    const instance = plainToInstance(CreateSkillDto, payload);

    expect(instance.name).toBe('Rust');
  });
});

// Règles de UpdateSkillDto
describe('US-05 UpdateSkillDto', () => {
  it('Given no change at all, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(UpdateSkillDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given the flag set to false, When validating, Then no field is rejected', async () => {
    const payload = { isActive: false };

    const fields = await invalidFields(UpdateSkillDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a flag sent as a text, When validating, Then isActive is rejected', async () => {
    const payload = { isActive: 'yes' };

    const fields = await invalidFields(UpdateSkillDto, payload);

    expect(fields).toEqual(['isActive']);
  });

  it('Given a blank name, When validating, Then name is rejected', async () => {
    const payload = { name: ' ' };

    const fields = await invalidFields(UpdateSkillDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given a name of 61 characters, When validating, Then name is rejected', async () => {
    const payload = { name: 'a'.repeat(61) };

    const fields = await invalidFields(UpdateSkillDto, payload);

    expect(fields).toEqual(['name']);
  });
});

// Règles de ListSkillsDto
describe('US-05 ListSkillsDto', () => {
  it('Given no filter, When validating, Then no field is rejected', async () => {
    const payload = {};

    const fields = await invalidFields(ListSkillsDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given the text true for all, When converting the payload, Then it becomes the boolean true', () => {
    const payload = { all: 'true' };

    const instance = plainToInstance(ListSkillsDto, payload);

    expect(instance.all).toBe(true);
  });

  it('Given the boolean true for all, When converting the payload, Then it stays true', () => {
    const payload = { all: true };

    const instance = plainToInstance(ListSkillsDto, payload);

    expect(instance.all).toBe(true);
  });

  it('Given the text false for all, When converting the payload, Then it becomes the boolean false', () => {
    const payload = { all: 'false' };

    const instance = plainToInstance(ListSkillsDto, payload);

    expect(instance.all).toBe(false);
  });

  it('Given any other text for all, When converting the payload, Then it becomes false', () => {
    const payload = { all: 'maybe' };

    const instance = plainToInstance(ListSkillsDto, payload);

    expect(instance.all).toBe(false);
  });

  it('Given no value for all, When converting the payload, Then it stays undefined', () => {
    const payload = {};

    const instance = plainToInstance(ListSkillsDto, payload);

    expect(instance.all).toBeUndefined();
  });

  it('Given a search text with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { q: '  py  ' };

    const instance = plainToInstance(ListSkillsDto, payload);

    expect(instance.q).toBe('py');
  });
});
