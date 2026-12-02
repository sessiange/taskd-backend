// DTO du référentiel de compétences
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { Trim } from '../../common/utils.js';

// POST /skills (admin)
export class CreateSkillDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(60)
  name!: string;
}

// PATCH /skills/:id (admin) : renommer et/ou (dés)activer
export class UpdateSkillDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(60)
  name?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

// GET /skills?q=java&all=true
export class ListSkillsDto {
  @IsOptional() @Trim() @IsString()
  q?: string; // Recherche par nom

  // "all=true" inclut les compétences désactivées (réservé à l'admin)
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  all?: boolean;
}
