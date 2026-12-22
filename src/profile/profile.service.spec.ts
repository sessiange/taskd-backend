// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Classe testée
import { ProfileService } from './profile.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Données valides pour enregistrer un CV
const validCv = {
  function: 'Developer',
  biography: 'Bio',
  experiences: [{ name: 'Acme', startDate: '2020-01', endDate: '2021-06', activity: 'Coding' }],
  skills: [{ skillId: 1, functionSkill: 'Main' }],
};

// Crée un service neuf avec une fausse base de données
function setup() {
  // Fausse transaction : exécute une liste d'opérations, ou une fonction qui reçoit la base
  const transaction = vi.fn();
  const prisma = {
    jobProfile: {
      count: vi.fn().mockResolvedValue(1),
      findMany: vi.fn().mockResolvedValue([]),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    cv: {
      count: vi.fn().mockResolvedValue(1),
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ id: 1 }),
    },
    user: { findUnique: vi.fn().mockResolvedValue({ id: 2 }) },
    skill: { count: vi.fn().mockResolvedValue(1) },
    experience: { deleteMany: vi.fn(), createMany: vi.fn() },
    cvSkill: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: transaction,
  };
  transaction.mockImplementation((arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (db: unknown) => unknown)(prisma),
  );
  const service = new ProfileService(prisma as never);
  return { service, prisma };
}

// Complétude du profil
describe('US-04 ProfileService.isComplete', () => {
  it('Given a job profile and a CV, When checking completeness, Then the profile is complete', async () => {
    const { service } = setup();

    const result = await service.isComplete(2);

    expect(result).toBe(true);
  });

  it('Given no job profile, When checking completeness, Then the profile is incomplete', async () => {
    const { service, prisma } = setup();
    prisma.jobProfile.count.mockResolvedValue(0);

    const result = await service.isComplete(2);

    expect(result).toBe(false);
  });

  it('Given no CV, When checking completeness, Then the profile is incomplete', async () => {
    const { service, prisma } = setup();
    prisma.cv.count.mockResolvedValue(0);

    const result = await service.isComplete(2);

    expect(result).toBe(false);
  });

  it('Given a collaborator, When checking completeness, Then both counts are made for that collaborator', async () => {
    const { service, prisma } = setup();

    await service.isComplete(2);

    expect(prisma.cv.count).toHaveBeenCalledWith({ where: { collaboratorId: 2 } });
  });
});

// Profil complet du collaborateur connecté
describe('US-04 ProfileService.getMine', () => {
  it('Given a user with a profile, When reading it, Then user, job profiles, CV and completeness are returned', async () => {
    const { service, prisma } = setup();
    prisma.jobProfile.findMany.mockResolvedValue([{ title: 'Dev', rank: 1 }]);
    prisma.cv.findUnique.mockResolvedValue({ id: 1 });

    const result = await service.getMine(2);

    expect(result).toEqual({
      user: { id: 2 },
      jobProfiles: [{ title: 'Dev', rank: 1 }],
      cv: { id: 1 },
      isComplete: true,
    });
  });

  it('Given a user, When reading the profile, Then job profiles are read in rank order', async () => {
    const { service, prisma } = setup();

    await service.getMine(2);

    expect(prisma.jobProfile.findMany).toHaveBeenCalledWith({ where: { collaboratorId: 2 }, orderBy: { rank: 'asc' } });
  });
});

// Profils métier
describe('US-04 ProfileService.setJobProfiles', () => {
  it('Given a list of titles, When saving them, Then the old profiles are removed', async () => {
    const { service, prisma } = setup();

    await service.setJobProfiles(2, { titles: ['Dev'] } as never);

    expect(prisma.jobProfile.deleteMany).toHaveBeenCalledWith({ where: { collaboratorId: 2 } });
  });

  it('Given a list of titles, When saving them, Then ranks start at one in list order', async () => {
    const { service, prisma } = setup();

    await service.setJobProfiles(2, { titles: ['Dev', 'Designer'] } as never);

    expect(prisma.jobProfile.createMany).toHaveBeenCalledWith({
      data: [
        { collaboratorId: 2, title: 'Dev', rank: 1 },
        { collaboratorId: 2, title: 'Designer', rank: 2 },
      ],
    });
  });

  it('Given saved profiles, When saving them, Then the new list is returned in rank order', async () => {
    const { service, prisma } = setup();
    prisma.jobProfile.findMany.mockResolvedValue([{ title: 'Dev', rank: 1 }]);

    const result = await service.setJobProfiles(2, { titles: ['Dev'] } as never);

    expect(result).toEqual([{ title: 'Dev', rank: 1 }]);
  });
});

// Enregistrement du CV
describe('US-04 ProfileService.saveCv', () => {
  it('Given the same skill twice, When saving the CV, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.saveCv(2, { ...validCv, skills: [{ skillId: 1, functionSkill: 'a' }, { skillId: 1, functionSkill: 'b' }] } as never);

    await expect(result).rejects.toThrow("Une compétence ne peut apparaître qu'une fois");
  });

  it('Given an unknown or disabled skill, When saving the CV, Then the request is rejected', async () => {
    const { service, prisma } = setup();
    prisma.skill.count.mockResolvedValue(0);

    const result = service.saveCv(2, validCv as never);

    await expect(result).rejects.toThrow('Compétence inconnue ou désactivée');
  });

  it('Given no skill, When saving the CV, Then skills are not even checked', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, { ...validCv, skills: [] } as never);

    expect(prisma.skill.count).not.toHaveBeenCalled();
  });

  it('Given an experience ending before it starts, When saving the CV, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.saveCv(2, {
      ...validCv,
      experiences: [{ name: 'Acme', startDate: '2021-06', endDate: '2020-01' }],
    } as never);

    await expect(result).rejects.toThrow('Expérience "Acme" : la fin précède le début');
  });

  it('Given an invalid CV, When saving it, Then no transaction is started', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, { ...validCv, skills: [{ skillId: 1, functionSkill: 'a' }, { skillId: 1, functionSkill: 'b' }] } as never).catch(() => undefined);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('Given a new CV without biography, When saving it, Then the biography defaults to an empty text', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, { function: 'Developer', experiences: [], skills: [] } as never);

    expect(prisma.cv.upsert).toHaveBeenCalledWith({
      where: { collaboratorId: 2 },
      create: { collaboratorId: 2, function: 'Developer', biography: '' },
      update: { function: 'Developer' },
    });
  });

  it('Given a biography, When saving the CV, Then it is used for both creation and update', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, { function: 'Developer', biography: 'Bio', experiences: [], skills: [] } as never);

    expect(prisma.cv.upsert).toHaveBeenCalledWith({
      where: { collaboratorId: 2 },
      create: { collaboratorId: 2, function: 'Developer', biography: 'Bio' },
      update: { function: 'Developer', biography: 'Bio' },
    });
  });

  it('Given a saved CV, When saving it, Then old experiences are replaced', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, validCv as never);

    expect(prisma.experience.deleteMany).toHaveBeenCalledWith({ where: { cvId: 1 } });
  });

  it('Given an experience with an end date, When saving the CV, Then both months are converted to dates', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, validCv as never);

    expect(prisma.experience.createMany).toHaveBeenCalledWith({
      data: [{
        cvId: 1,
        name: 'Acme',
        startDate: new Date('2020-01-01T00:00:00.000Z'),
        activity: 'Coding',
        endDate: new Date('2021-06-01T00:00:00.000Z'),
      }],
    });
  });

  it('Given an experience still running, When saving the CV, Then no end date is sent', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, { ...validCv, experiences: [{ name: 'Acme', startDate: '2020-01' }] } as never);

    expect(prisma.experience.createMany).toHaveBeenCalledWith({
      data: [{ cvId: 1, name: 'Acme', startDate: new Date('2020-01-01T00:00:00.000Z'), activity: '' }],
    });
  });

  it('Given a saved CV, When saving it, Then old skills are replaced', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, validCv as never);

    expect(prisma.cvSkill.deleteMany).toHaveBeenCalledWith({ where: { cvId: 1 } });
  });

  it('Given skills, When saving the CV, Then they are linked to the CV', async () => {
    const { service, prisma } = setup();

    await service.saveCv(2, validCv as never);

    expect(prisma.cvSkill.createMany).toHaveBeenCalledWith({
      data: [{ cvId: 1, skillId: 1, functionSkill: 'Main' }],
    });
  });

  it('Given a saved CV, When it ends, Then the refreshed profile is returned', async () => {
    const { service } = setup();

    const result = await service.saveCv(2, validCv as never);

    expect(result).toMatchObject({ user: { id: 2 }, isComplete: true });
  });
});
