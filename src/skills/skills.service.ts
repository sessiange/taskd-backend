// Service du référentiel de compétences
import { ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { compact } from '../common/utils.js';
import { CreateSkillDto, UpdateSkillDto } from './dto/skill.dto.js';

// Compétences de départ (insérées une seule fois si la table est vide)
const DEFAULT_SKILLS = [
  'JavaScript', 'TypeScript', 'Python', 'Développement web', 'Développement mobile',
  'Design graphique', 'UI/UX', 'Rédaction', 'Traduction', 'Marketing digital',
  'Montage vidéo', 'Photographie', 'Comptabilité', 'Saisie de données',
];

@Injectable()
export class SkillsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  // Au démarrage : remplit le référentiel s'il est vide
  async onModuleInit(): Promise<void> {
    if ((await this.prisma.skill.count()) === 0) {
      await this.prisma.skill.createMany({ data: DEFAULT_SKILLS.map((name) => ({ name })), skipDuplicates: true });
    }
  }

  // Liste les compétences (actives seulement, sauf demande admin)
  list(q: string | undefined, includeInactive: boolean) {
    const where: Prisma.SkillWhereInput = {
      ...(includeInactive ? {} : { isActive: true }),
      ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
    };
    return this.prisma.skill.findMany({ where, orderBy: { name: 'asc' } });
  }

  // Ajoute une compétence (nom unique sans tenir compte de la casse)
  async create(dto: CreateSkillDto) {
    const exists = await this.prisma.skill.findFirst({
      where: { name: { equals: dto.name, mode: 'insensitive' } },
    });
    if (exists) throw new ConflictException('Cette compétence existe déjà');
    return this.prisma.skill.create({ data: { name: dto.name } });
  }

  // Modifie une compétence
  async update(id: number, dto: UpdateSkillDto) {
    const skill = await this.prisma.skill.findUnique({ where: { id } });
    if (!skill) throw new NotFoundException('Compétence introuvable');

    // Un renommage ne doit pas créer de doublon
    if (dto.name !== undefined) {
      const dup = await this.prisma.skill.findFirst({
        where: { id: { not: id }, name: { equals: dto.name, mode: 'insensitive' } },
      });
      if (dup) throw new ConflictException('Cette compétence existe déjà');
    }

    return this.prisma.skill.update({
      where: { id },
      data: compact({ name: dto.name, isActive: dto.isActive }),
    });
  }
}
