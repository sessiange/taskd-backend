// Petit utilitaire : crée une notification pour un utilisateur.
// db peut être le client Prisma ou une transaction en cours (la notification suit alors la transaction).
import { Prisma } from '@prisma/client';

export async function notify(
  db: Prisma.TransactionClient,
  userId: number,
  type: string,
  message: string,
  link?: string,
): Promise<void> {
  await db.notification.create({
    data: {
      userId,
      type,
      message,
      // Le lien n'est ajouté que s'il est fourni (exactOptionalPropertyTypes)
      ...(link !== undefined ? { link } : {}),
    },
  });
}
