// Service du profil collaborateur : profils métier, CV, complétude
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { compact } from '../common/utils.js';
import { SaveCvDto, SetJobProfilesDto } from './dto/profile.dto.js';

// Convertit "AAAA-MM" en date (1er jour du mois, UTC)
function monthToDate(value: string): Date {
  return new Date(`${value}-01T00:00:00.000Z`);
}

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  // RÈGLE DE COMPLÉTUDE (hypothèse) : au moins un profil métier ET un CV.
  // Une seule fonction : si le CDC précise autre chose, on ne change que celle-ci.
  async isComplete(collaboratorId: number): Promise<boolean> {
    const [profiles, cv] = await Promise.all([
      this.prisma.jobProfile.count({ where: { collaboratorId } }),
      this.prisma.cv.count({ where: { collaboratorId } }),
    ]);
    return profiles > 0 && cv > 0;
  }

  // Profil complet du collaborateur connecté
  async getMine(userId: number) {
    const [user, jobProfiles, cv, complete] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, firstName: true, lastName: true, username: true, profession: true, email: true, phoneNumber: true },
      }),
      this.prisma.jobProfile.findMany({ where: { collaboratorId: userId }, orderBy: { rank: 'asc' } }),
      this.prisma.cv.findUnique({
        where: { collaboratorId: userId },
        include: {
          experiences: { orderBy: { startDate: 'desc' } },
          skills: { include: { skill: { select: { id: true, name: true } } } },
        },
      }),
      this.isComplete(userId),
    ]);
    return { user, jobProfiles, cv, isComplete: complete };
  }

  // Remplace la liste des profils métier (le rang = position dans la liste, à partir de 1)
  async setJobProfiles(userId: number, dto: SetJobProfilesDto) {
    await this.prisma.$transaction([
      this.prisma.jobProfile.deleteMany({ where: { collaboratorId: userId } }),
      this.prisma.jobProfile.createMany({
        data: dto.titles.map((title, index) => ({ collaboratorId: userId, title, rank: index + 1 })),
      }),
    ]);
    return this.prisma.jobProfile.findMany({ where: { collaboratorId: userId }, orderBy: { rank: 'asc' } });
  }

  // Enregistre (crée ou remplace) le CV complet
  async saveCv(userId: number, dto: SaveCvDto) {
    // Pas deux fois la même compétence
    const skillIds = dto.skills.map((s) => s.skillId);
    if (new Set(skillIds).size !== skillIds.length) {
      throw new BadRequestException('Une compétence ne peut apparaître qu\'une fois');
    }
    // Les compétences doivent exister dans le référentiel et être actives
    if (skillIds.length > 0) {
      const found = await this.prisma.skill.count({ where: { id: { in: skillIds }, isActive: true } });
      if (found !== skillIds.length) throw new BadRequestException('Compétence inconnue ou désactivée');
    }
    // Chaque expérience : fin >= début (les dates AAAA-MM se comparent comme du texte)
    for (const exp of dto.experiences) {
      if (exp.endDate !== undefined && exp.endDate < exp.startDate) {
        throw new BadRequestException(`Expérience "${exp.name}" : la fin précède le début`);
      }
    }

    // Tout dans une transaction : soit tout est enregistré, soit rien
    await this.prisma.$transaction(async (tx) => {
      // Crée le CV ou met à jour la fonction / biographie
      const cv = await tx.cv.upsert({
        where: { collaboratorId: userId },
        create: { collaboratorId: userId, function: dto.function, biography: dto.biography ?? '' },
        update: compact({ function: dto.function, biography: dto.biography }),
      });
      // Remplace les expériences
      await tx.experience.deleteMany({ where: { cvId: cv.id } });
      await tx.experience.createMany({
        data: dto.experiences.map((e) => ({
          cvId: cv.id,
          name: e.name,
          startDate: monthToDate(e.startDate),
          activity: e.activity ?? '',
          ...(e.endDate !== undefined ? { endDate: monthToDate(e.endDate) } : {}),
        })),
      });
      // Remplace les compétences
      await tx.cvSkill.deleteMany({ where: { cvId: cv.id } });
      await tx.cvSkill.createMany({
        data: dto.skills.map((s) => ({ cvId: cv.id, skillId: s.skillId, functionSkill: s.functionSkill })),
      });
    });

    return this.getMine(userId);
  }
}
