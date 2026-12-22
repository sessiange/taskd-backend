// DTO des avis
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../../common/utils.js';

// POST /tasks/:taskId/reviews
export class CreateReviewDto {
  @IsInt() @Min(1) @Max(5)
  rating!: number; // Note de 1 à 5

  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  comment?: string;

  // Pour un délégueur : le collaborateur évalué (facultatif s'il n'y en a qu'un)
  @IsOptional() @IsInt()
  targetId?: number;
}
