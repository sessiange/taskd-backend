// Statut d'une offre : il n'est PAS stocké, il se déduit des statuts de ses tâches (CDC, règle 11)
import { TaskStatus } from '@prisma/client';

// Les statuts possibles d'une offre
export const OFFER_STATUSES = ['DRAFT', 'OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

// Calcule le statut de l'offre à partir de la liste des statuts de ses tâches
export function deriveOfferStatus(taskStatuses: TaskStatus[]): OfferStatus {
  // Aucune tâche : l'offre est un brouillon
  if (taskStatuses.length === 0) return 'DRAFT';

  // On ignore les tâches annulées pour juger l'avancement
  const active = taskStatuses.filter((s) => s !== 'CANCELLED');

  // Toutes annulées : offre annulée
  if (active.length === 0) return 'CANCELLED';

  // Toutes en brouillon : offre brouillon
  if (active.every((s) => s === 'DRAFT')) return 'DRAFT';

  // Toutes terminées (validées ou clôturées) : offre terminée
  if (active.every((s) => s === 'VALIDATED' || s === 'CLOSED')) return 'COMPLETED';

  // Au moins une tâche encore ouverte aux candidatures : offre ouverte
  if (active.some((s) => s === 'PUBLISHED' || s === 'SELECTING')) return 'OPEN';

  // Sinon (attribuée, en cours, livrée, en litige) : offre en cours
  return 'IN_PROGRESS';
}
