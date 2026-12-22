// DTO du suivi des tâches
import { IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { TaskStatus } from '@prisma/client';
import { Trim } from '../../common/utils.js';
import { PaginationDto } from '../../common/pagination.js';

// PATCH /tasks/:id/progress : avancement en pourcentage
export class ProgressDto {
  @IsInt() @Min(0) @Max(100)
  progress!: number;
}

// POST /tasks/:id/dispute : motif du litige
export class DisputeDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(1000)
  reason!: string;
}

// Issues possibles d'un litige (décision de l'admin)
export const DISPUTE_DECISIONS = ['FAVOR_COLLABORATOR', 'FAVOR_DELEGATOR', 'RESUME'] as const;
export type DisputeDecision = (typeof DISPUTE_DECISIONS)[number];

// POST /tasks/:id/resolve : décision de l'admin
export class ResolveDisputeDto {
  @IsIn(DISPUTE_DECISIONS)
  decision!: DisputeDecision;

  // Explication transmise aux deux parties (facultatif)
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  note?: string;
}

// GET /tracking/mine?status=&page=
export class ListTrackingDto extends PaginationDto {
  @IsOptional() @IsEnum(TaskStatus)
  status?: TaskStatus;
}
