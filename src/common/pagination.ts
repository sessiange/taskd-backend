// Pagination commune à toutes les listes
import { IsInt, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';

// Taille de page fixée par le CDC
export const OFFERS_PAGE_SIZE = 5;  // liste des offres du délégueur
export const DEFAULT_PAGE_SIZE = 10; // tâches publiques, candidatures, candidats

// DTO de base : ?page=2 (commence à 1)
export class PaginationDto {
  @IsOptional()
  @Type(() => Number) // Convertit "2" en 2
  @IsInt()
  @Min(1)
  page?: number;
}

// Enveloppe standard renvoyée par les routes de liste
export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

// Construit la réponse paginée à partir des éléments de la page et du total
export function paginated<T>(data: T[], total: number, page: number, pageSize: number): Paginated<T> {
  return {
    data,
    meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}
