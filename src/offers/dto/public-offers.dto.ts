// DTO de la recherche publique d'offres (côté collaborateur)
import { IsIn, IsInt, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { Trim } from '../../common/utils.js';
import { PaginationDto } from '../../common/pagination.js';

// GET /marketplace/offers?q=&skillId=&sort=&page=
export class PublicOffersDto extends PaginationDto {
  @IsOptional() @Trim() @IsString()
  q?: string; // Recherche dans le nom et la description

  @IsOptional() @Type(() => Number) @IsInt()
  skillId?: number; // Offres ayant une tâche ouverte qui requiert cette compétence

  @IsOptional() @IsIn(['recent', 'budget'])
  sort?: 'recent' | 'budget'; // Récentes d'abord (défaut) ou budget maximum décroissant
}
