// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { ConflictException, NotFoundException } from '@nestjs/common';
// Classe testée
import { SkillsService } from './skills.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Crée un service neuf avec une fausse base de données
function setup() {
  const prisma = {
    skill: {
      count: vi.fn().mockResolvedValue(0),
      createMany: vi.fn().mockResolvedValue({ count: 14 }),
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue({ id: 3, name: 'Python' }),
      create: vi.fn().mockResolvedValue({ id: 20 }),
      update: vi.fn().mockResolvedValue({ id: 3 }),
    },
  };
  const service = new SkillsService(prisma as never);
  return { service, prisma };
}

// Remplissage au démarrage
describe('US-05 SkillsService.onModuleInit', () => {
  it('Given an empty table, When the module starts, Then default skills are inserted', async () => {
    const { service, prisma } = setup();

    await service.onModuleInit();

    expect(prisma.skill.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.arrayContaining([{ name: 'JavaScript' }, { name: 'Saisie de données' }]) }),
    );
  });

  it('Given an empty table, When the module starts, Then duplicates are skipped', async () => {
    const { service, prisma } = setup();

    await service.onModuleInit();

    expect(prisma.skill.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
  });

  it('Given existing skills, When the module starts, Then nothing is inserted', async () => {
    const { service, prisma } = setup();
    prisma.skill.count.mockResolvedValue(5);

    await service.onModuleInit();

    expect(prisma.skill.createMany).not.toHaveBeenCalled();
  });
});

// Liste des compétences
describe('US-05 SkillsService.list', () => {
  it('Given no option, When listing, Then only active skills are read by name', async () => {
    const { service, prisma } = setup();

    await service.list(undefined, false);

    expect(prisma.skill.findMany).toHaveBeenCalledWith({ where: { isActive: true }, orderBy: { name: 'asc' } });
  });

  it('Given the admin option, When listing, Then inactive skills are included', async () => {
    const { service, prisma } = setup();

    await service.list(undefined, true);

    expect(prisma.skill.findMany).toHaveBeenCalledWith({ where: {}, orderBy: { name: 'asc' } });
  });

  it('Given a search text, When listing, Then the name is searched ignoring case', async () => {
    const { service, prisma } = setup();

    await service.list('py', false);

    expect(prisma.skill.findMany).toHaveBeenCalledWith({
      where: { isActive: true, name: { contains: 'py', mode: 'insensitive' } },
      orderBy: { name: 'asc' },
    });
  });

  it('Given found skills, When listing, Then they are returned', async () => {
    const { service, prisma } = setup();
    prisma.skill.findMany.mockResolvedValue([{ id: 1 }]);

    const result = await service.list(undefined, false);

    expect(result).toEqual([{ id: 1 }]);
  });
});

// Création
describe('US-05 SkillsService.create', () => {
  it('Given a name already used in another case, When creating, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.skill.findFirst.mockResolvedValue({ id: 1 });

    const result = service.create({ name: 'python' } as never);

    await expect(result).rejects.toThrow(ConflictException);
  });

  it('Given a new name, When creating, Then the uniqueness check ignores case', async () => {
    const { service, prisma } = setup();

    await service.create({ name: 'Rust' } as never);

    expect(prisma.skill.findFirst).toHaveBeenCalledWith({ where: { name: { equals: 'Rust', mode: 'insensitive' } } });
  });

  it('Given a new name, When creating, Then the skill is stored with that name', async () => {
    const { service, prisma } = setup();

    await service.create({ name: 'Rust' } as never);

    expect(prisma.skill.create).toHaveBeenCalledWith({ data: { name: 'Rust' } });
  });

  it('Given a new name, When creating, Then the created skill is returned', async () => {
    const { service } = setup();

    const result = await service.create({ name: 'Rust' } as never);

    expect(result).toEqual({ id: 20 });
  });
});

// Modification
describe('US-05 SkillsService.update', () => {
  it('Given an unknown skill, When updating, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.skill.findUnique.mockResolvedValue(null);

    const result = service.update(3, { name: 'Go' } as never);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a new name already used by another skill, When updating, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.skill.findFirst.mockResolvedValue({ id: 8 });

    const result = service.update(3, { name: 'Go' } as never);

    await expect(result).rejects.toThrow('Cette compétence existe déjà');
  });

  it('Given a rename, When updating, Then the duplicate check excludes the skill itself', async () => {
    const { service, prisma } = setup();

    await service.update(3, { name: 'Go' } as never);

    expect(prisma.skill.findFirst).toHaveBeenCalledWith({
      where: { id: { not: 3 }, name: { equals: 'Go', mode: 'insensitive' } },
    });
  });

  it('Given no new name, When updating, Then no duplicate check is made', async () => {
    const { service, prisma } = setup();

    await service.update(3, { isActive: false } as never);

    expect(prisma.skill.findFirst).not.toHaveBeenCalled();
  });

  it('Given only the active flag set to false, When updating, Then false is kept and the name is left out', async () => {
    const { service, prisma } = setup();

    await service.update(3, { isActive: false } as never);

    expect(prisma.skill.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { isActive: false } });
  });

  it('Given a name and a flag, When updating, Then both are saved', async () => {
    const { service, prisma } = setup();

    await service.update(3, { name: 'Go', isActive: true } as never);

    expect(prisma.skill.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { name: 'Go', isActive: true } });
  });

  it('Given a valid change, When updating, Then the updated skill is returned', async () => {
    const { service } = setup();

    const result = await service.update(3, { name: 'Go' } as never);

    expect(result).toEqual({ id: 3 });
  });
});
