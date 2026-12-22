// DTO des tâches
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RequiredLevel } from '@prisma/client';
import { Trim } from '../../common/utils.js';
import { PaginationDto } from '../../common/pagination.js';

// POST /offers/:offerId/tasks : création en brouillon (seuls nom, description et échéance sont obligatoires)
export class CreateTaskDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(120)
  name!: string;

  @Trim() @IsString() @IsNotEmpty() @MaxLength(5000)
  description!: string;

  // Échéance au format ISO (ex : 2026-12-31 ou 2026-12-31T18:00:00Z)
  @IsDateString()
  deadline!: string;

  // Requis seulement à la publication
  @IsOptional() @IsInt() @Min(0)
  minBudget?: number;

  @IsOptional() @IsInt() @Min(0)
  maxBudget?: number;

  @IsOptional() @IsEnum(RequiredLevel)
  requiredLevel?: RequiredLevel;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  placesCount?: number;

  // Compétences requises (ids du référentiel)
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsInt({ each: true })
  skillIds?: number[];
}

// PATCH /tasks/:id : mêmes champs, tous facultatifs (tâche en brouillon uniquement)
export class UpdateTaskDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(120)
  name?: string;

  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsDateString()
  deadline?: string;

  @IsOptional() @IsInt() @Min(0)
  minBudget?: number;

  @IsOptional() @IsInt() @Min(0)
  maxBudget?: number;

  @IsOptional() @IsEnum(RequiredLevel)
  requiredLevel?: RequiredLevel;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  placesCount?: number;

  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsInt({ each: true })
  skillIds?: number[];
}

// GET /tasks : liste publique avec filtres
export class ListTasksDto extends PaginationDto {
  @IsOptional() @Trim() @IsString()
  q?: string; // Recherche dans le nom et la description

  @IsOptional() @Type(() => Number) @IsInt()
  skillId?: number; // Filtre par compétence

  @IsOptional() @IsEnum(RequiredLevel)
  level?: RequiredLevel;

  // Fourchette : la tâche doit chevaucher [minBudget, maxBudget]
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  minBudget?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  maxBudget?: number;

  // Tri : récentes (défaut), échéance proche, budget décroissant
  @IsOptional() @IsIn(['recent', 'deadline', 'budget'])
  sort?: 'recent' | 'deadline' | 'budget';
}
