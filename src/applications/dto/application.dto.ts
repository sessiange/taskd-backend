// DTO des candidatures
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ApplicationStatus } from '@prisma/client';
import { Trim } from '../../common/utils.js';
import { PaginationDto } from '../../common/pagination.js';

// POST /tasks/:taskId/applications : message de motivation facultatif
export class ApplyDto {
  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  motivationMessage?: string;
}

// POST /tasks/:taskId/applications/:collaboratorId/accept : montant convenu en francs CFA
export class AcceptDto {
  @IsInt() @Min(0)
  agreedAmount!: number;
}

// POST /tasks/:taskId/applications/:collaboratorId/refuse : motif facultatif
export class RefuseDto {
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  reason?: string;
}

// GET /applications/me et GET /tasks/:taskId/applications : pagination + filtre de statut
export class ListApplicationsDto extends PaginationDto {
  @IsOptional() @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;
}
