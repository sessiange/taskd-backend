// Outils de test de Vitest
import { describe, expect, it } from 'vitest';
// Convertit un objet simple en instance de classe (applique les décorateurs Transform)
import { plainToInstance } from 'class-transformer';
// Éléments testés
import { Lowercase, Trim, compact } from './utils.js';

// Classe d'essai qui utilise les deux décorateurs
class SampleDto {
  // Espaces retirés
  @Trim()
  name?: unknown;

  // Espaces retirés et minuscules
  @Lowercase()
  email?: unknown;
}

// Retrait des champs vides
describe('TECH-05 compact', () => {
  it('Given an object with undefined values, When compacting it, Then those keys are removed', () => {
    const input = { a: 1, b: undefined, c: 'x' };

    const result = compact(input);

    expect(result).toEqual({ a: 1, c: 'x' });
  });

  it('Given falsy but defined values, When compacting it, Then they are kept', () => {
    const input = { zero: 0, empty: '', no: false, nothing: null };

    const result = compact(input);

    expect(result).toEqual({ zero: 0, empty: '', no: false, nothing: null });
  });
});

// Décorateurs de DTO
describe('TECH-05 Trim and Lowercase', () => {
  it('Given a text with spaces, When applying Trim, Then the spaces are removed and the case is kept', () => {
    const body = { name: '  Ada Lovelace ' };

    const result = plainToInstance(SampleDto, body);

    expect(result.name).toBe('Ada Lovelace');
  });

  it('Given an email with spaces and capitals, When applying Lowercase, Then it is trimmed and lowercased', () => {
    const body = { email: ' Ada@Example.COM ' };

    const result = plainToInstance(SampleDto, body);

    expect(result.email).toBe('ada@example.com');
  });

  it('Given a value that is not a text, When applying Trim, Then it is returned unchanged', () => {
    const body = { name: 42 };

    const result = plainToInstance(SampleDto, body);

    expect(result.name).toBe(42);
  });

  it('Given a value that is not a text, When applying Lowercase, Then it is returned unchanged', () => {
    const body = { email: null };

    const result = plainToInstance(SampleDto, body);

    expect(result.email).toBeNull();
  });
});
