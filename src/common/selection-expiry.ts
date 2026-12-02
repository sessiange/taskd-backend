// Expiration "paresseuse" des sélections : un collaborateur retenu a 48 h pour répondre.
// Pas de tâche planifiée : on applique l'expiration au moment où on lit ou modifie les données.
import { Prisma } from '@prisma/client';

// Délai de réponse du collaborateur retenu (CDC)
export const SELECTION_HOURS = 48;

// Passe en EXPIRED les candidatures retenues restées sans réponse depuis plus de 48 h
// db : le client Prisma ou la transaction en cours ; taskId : limite à une tâche (facultatif)
export async function expireStaleSelections(
  db: Prisma.TransactionClient,
  taskId?: number,
): Promise<void> {
  // Date limite : maintenant moins 48 h
  const cutoff = new Date(Date.now() - SELECTION_HOURS * 60 * 60 * 1000);

  // Condition : retenue, sans réponse, décision plus ancienne que la limite
  const where: Prisma.ApplicationWhereInput = {
    status: 'ACCEPTED',
    employeeResponseDate: null,
    decisionDate: { lt: cutoff },
    ...(taskId !== undefined ? { taskId } : {}),
  };

  // On retient les tâches concernées avant de modifier les lignes
  const stale = await db.application.findMany({ where, select: { taskId: true } });
  if (stale.length === 0) return; // Rien à faire

  // Passage en EXPIRED avec la date de fin de délai
  await db.application.updateMany({ where, data: { status: 'EXPIRED' } });

  // Chaque tâche concernée peut repasser de "En sélection" à "Publiée"
  const taskIds = [...new Set(stale.map((a) => a.taskId))];
  for (const id of taskIds) {
    await syncSelectionStatus(db, id);
  }
}

// Si une tâche "En sélection" n'a plus aucun candidat retenu, elle redevient "Publiée"
export async function syncSelectionStatus(db: Prisma.TransactionClient, taskId: number): Promise<void> {
  // On lit le statut actuel de la tâche
  const task = await db.task.findUnique({ where: { id: taskId }, select: { status: true } });
  if (!task || task.status !== 'SELECTING') return; // Seul ce statut est concerné

  // On compte les candidats encore retenus (en attente ou confirmés)
  const kept = await db.application.count({ where: { taskId, status: 'ACCEPTED' } });

  // Plus personne : retour à "Publiée"
  if (kept === 0) {
    await db.task.update({ where: { id: taskId }, data: { status: 'PUBLISHED' } });
  }
}
