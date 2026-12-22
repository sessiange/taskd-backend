// Active les métadonnées nécessaires aux décorateurs (@Type en a besoin)
import 'reflect-metadata';
// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe (applique @Type) et valide les règles du DTO
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
// Éléments testés
import { DEFAULT_PAGE_SIZE, OFFERS_PAGE_SIZE, PaginationDto, paginated } from './pagination.js';

// Réponse paginée
describe('TECH-05 paginated', () => {
  it('Given 23 items and pages of 10, When building the response, Then there are 3 pages', () => {
    const items = [1, 2, 3];

    const result = paginated(items, 23, 3, 10);

    expect(result.meta.totalPages).toBe(3);
  });

  it('Given no item at all, When building the response, Then there is still one page', () => {
    const items: number[] = [];

    const result = paginated(items, 0, 1, 10);

    expect(result.meta.totalPages).toBe(1);
  });

  it('Given a page of items, When building the response, Then data and meta are returned together', () => {
    const items = ['a', 'b'];

    const result = paginated(items, 7, 2, 5);

    expect(result).toEqual({ data: ['a', 'b'], meta: { page: 2, pageSize: 5, total: 7, totalPages: 2 } });
  });

  it('Given the page size constants, When reading them, Then they match the specification', () => {
    const sizes = [OFFERS_PAGE_SIZE, DEFAULT_PAGE_SIZE];

    const result = sizes;

    expect(result).toEqual([5, 10]);
  });
});

// Paramètre ?page=
describe('TECH-05 PaginationDto', () => {
  it('Given the text "2", When converting the query, Then the page is the number 2', () => {
    const query = { page: '2' };

    const result = plainToInstance(PaginationDto, query);

    expect(result.page).toBe(2);
  });

  it('Given no page, When validating the query, Then there is no error', async () => {
    const dto = plainToInstance(PaginationDto, {});

    const result = await validate(dto);

    expect(result).toHaveLength(0);
  });

  it('Given page 0, When validating the query, Then it is rejected', async () => {
    const dto = plainToInstance(PaginationDto, { page: '0' });

    const result = await validate(dto);

    expect(result).toHaveLength(1);
  });

  it('Given a decimal page, When validating the query, Then it is rejected', async () => {
    const dto = plainToInstance(PaginationDto, { page: '1.5' });

    const result = await validate(dto);

    expect(result).toHaveLength(1);
  });
});
