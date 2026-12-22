// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Fonction testée
import { notify } from './notify.js';

// Fabrique une fausse base de données qui enregistre les notifications créées
function buildDb() {
  return { notification: { create: vi.fn() } };
}

// Création d'une notification
describe('TECH-03 notify', () => {
  it('Given a link, When notifying a user, Then the notification is created with that link', async () => {
    const db = buildDb();

    await notify(db as never, 3, 'SELECTED', 'You are selected', '/applications');

    expect(db.notification.create).toHaveBeenCalledWith({
      data: { userId: 3, type: 'SELECTED', message: 'You are selected', link: '/applications' },
    });
  });

  it('Given no link, When notifying a user, Then the link is not sent to the database', async () => {
    const db = buildDb();

    await notify(db as never, 3, 'SELECTED', 'You are selected');

    expect(db.notification.create).toHaveBeenCalledWith({
      data: { userId: 3, type: 'SELECTED', message: 'You are selected' },
    });
  });
});
