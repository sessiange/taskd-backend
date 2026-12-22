// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LoginDto } from './login.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Identifiants valides
const valid = { identifier: 'ada@mail.com', password: 'secret' };

// Règles de LoginDto
describe('US-05 LoginDto', () => {
  it('Given an email and a password, When validating, Then no field is rejected', async () => {
    const payload = valid;

    const fields = await invalidFields(LoginDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a username as identifier, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, identifier: 'ada_doe' };

    const fields = await invalidFields(LoginDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a blank identifier, When validating, Then identifier is rejected', async () => {
    const payload = { ...valid, identifier: '   ' };

    const fields = await invalidFields(LoginDto, payload);

    expect(fields).toEqual(['identifier']);
  });

  it('Given an empty password, When validating, Then password is rejected', async () => {
    const payload = { ...valid, password: '' };

    const fields = await invalidFields(LoginDto, payload);

    expect(fields).toEqual(['password']);
  });

  it('Given no password, When validating, Then password is rejected', async () => {
    const payload = { identifier: 'ada' };

    const fields = await invalidFields(LoginDto, payload);

    expect(fields).toEqual(['password']);
  });

  it('Given an identifier with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { ...valid, identifier: '  ada  ' };

    const instance = plainToInstance(LoginDto, payload);

    expect(instance.identifier).toBe('ada');
  });
});
