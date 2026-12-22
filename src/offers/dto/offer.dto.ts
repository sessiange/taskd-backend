// DTO des offres
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Trim } from '../../common/utils.js';
import { PaginationDto } from '../../common/pagination.js';
import { OFFER_STATUSES } from '../../common/offer-status.js';
import type { OfferStatus } from '../../common/offer-status.js';

// POST /offers : une offre naît sans tâche (statut déduit : brouillon)
export class CreateOfferDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(120)
  name!: string;

  // Budgets en francs CFA, entiers
  @IsInt() @Min(0)
  minBudget!: number;

  @IsInt() @Min(0)
  maxBudget!: number;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  description?: string;
}

// PATCH /offers/:id
export class UpdateOfferDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(120)
  name?: string;

  @IsOptional() @IsInt() @Min(0)
  minBudget?: number;

  @IsOptional() @IsInt() @Min(0)
  maxBudget?: number;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  description?: string;
}

// GET /offers?page=&status=&q=&sort=
export class ListOffersDto extends PaginationDto {
  // Filtre sur le statut déduit
  @IsOptional() @IsIn(OFFER_STATUSES)
  status?: OfferStatus;

  // Recherche dans le nom
  @IsOptional() @Trim() @IsString()
  q?: string;

  // Tri : récentes d'abord (défaut), anciennes d'abord, ou par nom
  @IsOptional() @IsIn(['recent', 'oldest', 'name'])
  sort?: 'recent' | 'oldest' | 'name';
}
