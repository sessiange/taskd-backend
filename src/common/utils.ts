// Petits utilitaires partagés
import { Transform } from 'class-transformer';

// Retire les propriétés valant undefined d'un objet.
// Nécessaire car tsconfig utilise exactOptionalPropertyTypes : Prisma refuse "champ: undefined".
export function compact<T extends object>(obj: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  // On garde uniquement les entrées dont la valeur est définie
  const entries = Object.entries(obj).filter(([, value]) => value !== undefined);
  // On reconstruit l'objet sans les champs vides
  return Object.fromEntries(entries) as { [K in keyof T]?: Exclude<T[K], undefined> };
}

// Décorateur de DTO : supprime les espaces au début et à la fin d'un texte
export const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

// Décorateur de DTO : met un texte en minuscules (utile pour les e-mails)
export const Lowercase = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );
