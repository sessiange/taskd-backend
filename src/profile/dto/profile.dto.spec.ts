// Active les métadonnées nécessaires aux décorateurs de conversion (@Type)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe et applique les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CvSkillDto, ExperienceDto, SaveCvDto, SetJobProfilesDto } from './profile.dto.js';

// Renvoie les noms des champs refusés par les règles du DTO (liste vide = tout est accepté)
async function invalidFields(dto: new () => object, payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, payload));
  return errors.map((e) => e.property).sort();
}

// Expérience valide
const experience = { name: 'Acme', startDate: '2020-01', endDate: '2021-06', activity: 'Coding' };
// CV valide
const cv = { function: 'Developer', biography: 'Bio', experiences: [experience], skills: [{ skillId: 1, functionSkill: 'Main' }] };

// Règles de SetJobProfilesDto
describe('US-04 SetJobProfilesDto', () => {
  it('Given one title, When validating, Then no field is rejected', async () => {
    const payload = { titles: ['Developer'] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given five titles, When validating, Then no field is rejected', async () => {
    const payload = { titles: ['a', 'b', 'c', 'd', 'e'] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given six titles, When validating, Then titles is rejected', async () => {
    const payload = { titles: ['a', 'b', 'c', 'd', 'e', 'f'] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual(['titles']);
  });

  it('Given no title, When validating, Then titles is rejected', async () => {
    const payload = { titles: [] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual(['titles']);
  });

  it('Given the same title twice, When validating, Then titles is rejected', async () => {
    const payload = { titles: ['Dev', 'Dev'] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual(['titles']);
  });

  it('Given a title made of spaces only, When validating, Then it is accepted because Trim does not reach array items', async () => {
    const payload = { titles: ['   '] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a title of 81 characters, When validating, Then titles is rejected', async () => {
    const payload = { titles: ['a'.repeat(81)] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual(['titles']);
  });

  it('Given a title that is not a text, When validating, Then titles is rejected', async () => {
    const payload = { titles: [5] };

    const fields = await invalidFields(SetJobProfilesDto, payload);

    expect(fields).toEqual(['titles']);
  });
});

// Règles de ExperienceDto
describe('US-04 ExperienceDto', () => {
  it('Given a complete experience, When validating, Then no field is rejected', async () => {
    const payload = experience;

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given an experience still running, When validating, Then no field is rejected', async () => {
    const payload = { name: 'Acme', startDate: '2020-01' };

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a start month 13, When validating, Then startDate is rejected', async () => {
    const payload = { ...experience, startDate: '2020-13' };

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual(['startDate']);
  });

  it('Given a start date without leading zero, When validating, Then startDate is rejected', async () => {
    const payload = { ...experience, startDate: '2020-1' };

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual(['startDate']);
  });

  it('Given a start date with a day, When validating, Then startDate is rejected', async () => {
    const payload = { ...experience, startDate: '2020-01-15' };

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual(['startDate']);
  });

  it('Given an end month 00, When validating, Then endDate is rejected', async () => {
    const payload = { ...experience, endDate: '2021-00' };

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual(['endDate']);
  });

  it('Given a blank name, When validating, Then name is rejected', async () => {
    const payload = { ...experience, name: '  ' };

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual(['name']);
  });

  it('Given an activity of 1001 characters, When validating, Then activity is rejected', async () => {
    const payload = { ...experience, activity: 'a'.repeat(1001) };

    const fields = await invalidFields(ExperienceDto, payload);

    expect(fields).toEqual(['activity']);
  });
});

// Règles de CvSkillDto
describe('US-04 CvSkillDto', () => {
  it('Given a skill with its function, When validating, Then no field is rejected', async () => {
    const payload = { skillId: 1, functionSkill: 'Main' };

    const fields = await invalidFields(CvSkillDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a skill id sent as a text, When validating, Then skillId is rejected', async () => {
    const payload = { skillId: '1', functionSkill: 'Main' };

    const fields = await invalidFields(CvSkillDto, payload);

    expect(fields).toEqual(['skillId']);
  });

  it('Given a blank function, When validating, Then functionSkill is rejected', async () => {
    const payload = { skillId: 1, functionSkill: ' ' };

    const fields = await invalidFields(CvSkillDto, payload);

    expect(fields).toEqual(['functionSkill']);
  });
});

// Règles de SaveCvDto
describe('US-04 SaveCvDto', () => {
  it('Given a complete CV, When validating, Then no field is rejected', async () => {
    const payload = cv;

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a CV without biography, When validating, Then no field is rejected', async () => {
    const payload = { ...cv, biography: undefined };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given a CV without any experience or skill, When validating, Then no field is rejected', async () => {
    const payload = { function: 'Developer', experiences: [], skills: [] };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual([]);
  });

  it('Given no function, When validating, Then function is rejected', async () => {
    const payload = { ...cv, function: '' };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual(['function']);
  });

  it('Given a biography of 2001 characters, When validating, Then biography is rejected', async () => {
    const payload = { ...cv, biography: 'a'.repeat(2001) };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual(['biography']);
  });

  it('Given an invalid experience inside, When validating, Then experiences is rejected', async () => {
    const payload = { ...cv, experiences: [{ ...experience, startDate: 'bad' }] };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual(['experiences']);
  });

  it('Given an invalid skill inside, When validating, Then skills is rejected', async () => {
    const payload = { ...cv, skills: [{ skillId: 'x', functionSkill: 'Main' }] };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual(['skills']);
  });

  it('Given 31 experiences, When validating, Then experiences is rejected', async () => {
    const payload = { ...cv, experiences: Array.from({ length: 31 }, () => experience) };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual(['experiences']);
  });

  it('Given 31 skills, When validating, Then skills is rejected', async () => {
    const payload = { ...cv, skills: Array.from({ length: 31 }, (_, i) => ({ skillId: i, functionSkill: 'F' })) };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual(['skills']);
  });

  it('Given no experiences list, When validating, Then experiences is rejected', async () => {
    const payload = { function: 'Developer', skills: [] };

    const fields = await invalidFields(SaveCvDto, payload);

    expect(fields).toEqual(['experiences']);
  });
});
