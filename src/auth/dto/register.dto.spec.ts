// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Formulaire d'inscription complet et valide
const valid = {
  lastName: 'Doe',
  firstName: 'Ada',
  username: 'ada_doe',
  profession: 'Developer',
  phoneNumber: '+22997000000',
  email: 'ada@mail.com',
  password: 'Passw0rdX',
  confirmPassword: 'Passw0rdX',
  roles: ['COLLABORATOR'],
  acceptCgu: true,
};

// Règles de RegisterDto
describe('US-03 RegisterDto', () => {
  it('Given a complete form, When validating, Then no field is rejected', async () => {
    const payload = valid;

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given both public roles, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, roles: ['DELEGATOR', 'COLLABORATOR'] };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an email with capital letters, When converting the payload, Then it is lowercased', () => {
    const payload = { ...valid, email: 'Ada@Mail.COM' };

    const instance = plainToInstance(RegisterDto, payload);

    expect(instance.email).toBe('ada@mail.com');
  });

  it('Given a username with spaces around, When converting the payload, Then it is trimmed', () => {
    const payload = { ...valid, username: '  ada_doe  ' };

    const instance = plainToInstance(RegisterDto, payload);

    expect(instance.username).toBe('ada_doe');
  });

  it('Given an invalid email, When validating, Then email is rejected', async () => {
    const payload = { ...valid, email: 'not-an-email' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['email']);
  });

  it('Given a username of two characters, When validating, Then username is rejected', async () => {
    const payload = { ...valid, username: 'ab' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['username']);
  });

  it('Given a username containing a space, When validating, Then username is rejected', async () => {
    const payload = { ...valid, username: 'ada doe' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['username']);
  });

  it('Given a username of 31 characters, When validating, Then username is rejected', async () => {
    const payload = { ...valid, username: 'a'.repeat(31) };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['username']);
  });

  it('Given a phone number with letters, When validating, Then phoneNumber is rejected', async () => {
    const payload = { ...valid, phoneNumber: 'abc12345' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['phoneNumber']);
  });

  it('Given a phone number with spaces, When validating, Then no field is rejected', async () => {
    const payload = { ...valid, phoneNumber: '+229 97 00 00 00' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a password without digit, When validating, Then password is rejected', async () => {
    const payload = { ...valid, password: 'Password' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['password']);
  });

  it('Given a password without capital letter, When validating, Then password is rejected', async () => {
    const payload = { ...valid, password: 'passw0rd1' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['password']);
  });

  it('Given a password without lower case letter, When validating, Then password is rejected', async () => {
    const payload = { ...valid, password: 'PASSW0RD1' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['password']);
  });

  it('Given a password of seven characters, When validating, Then password is rejected', async () => {
    const payload = { ...valid, password: 'Passw0r' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['password']);
  });

  it('Given a password longer than 72 characters, When validating, Then password is rejected', async () => {
    const payload = { ...valid, password: 'Passw0rd' + 'a'.repeat(65) };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['password']);
  });

  it('Given no password confirmation, When validating, Then confirmPassword is rejected', async () => {
    const payload = { ...valid, confirmPassword: undefined };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['confirmPassword']);
  });

  it('Given an empty last name, When validating, Then lastName is rejected', async () => {
    const payload = { ...valid, lastName: '   ' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['lastName']);
  });

  it('Given a first name of 81 characters, When validating, Then firstName is rejected', async () => {
    const payload = { ...valid, firstName: 'a'.repeat(81) };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['firstName']);
  });

  it('Given a profession of 101 characters, When validating, Then profession is rejected', async () => {
    const payload = { ...valid, profession: 'a'.repeat(101) };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['profession']);
  });

  it('Given no role, When validating, Then roles is rejected', async () => {
    const payload = { ...valid, roles: [] };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['roles']);
  });

  it('Given the same role twice, When validating, Then roles is rejected', async () => {
    const payload = { ...valid, roles: ['COLLABORATOR', 'COLLABORATOR'] };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['roles']);
  });

  it('Given the administrator role, When validating, Then roles is rejected', async () => {
    const payload = { ...valid, roles: ['ADMIN'] };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['roles']);
  });

  it('Given CGU not accepted, When validating, Then acceptCgu is rejected', async () => {
    const payload = { ...valid, acceptCgu: false };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['acceptCgu']);
  });

  it('Given CGU sent as a text, When validating, Then acceptCgu is rejected', async () => {
    const payload = { ...valid, acceptCgu: 'true' };

    const fields = await invalidFields(RegisterDto, payload);

    expect(fields).toEqual(['acceptCgu']);
  });
});
