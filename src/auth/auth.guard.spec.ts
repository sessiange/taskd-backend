// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Erreur levée quand le jeton est absent
import { UnauthorizedException } from '@nestjs/common';
// Classe testée
import { AuthGuard } from './auth.guard.js';

// Remplace le service d'authentification : il a ses propres tests
vi.mock('./auth.service.js', () => ({ AuthService: class {} }));

// Fabrique le guard avec un faux service, et un contexte HTTP portant la requête donnée
function setup(headers: Record<string, string | undefined>) {
  // Faux service : renvoie un utilisateur connecté fictif
  const auth = { validateSession: vi.fn().mockResolvedValue({ userId: 1, sessionId: 9, roles: ['DELEGATOR'] }) };
  // Fausse requête HTTP
  const request: { headers: Record<string, string | undefined>; auth?: unknown } = { headers };
  // Faux contexte NestJS qui donne accès à la requête
  const context = { switchToHttp: () => ({ getRequest: () => request }) } as never;
  const guard = new AuthGuard(auth as never);
  return { guard, auth, request, context };
}

// Contrôle du jeton
describe('US-05 AuthGuard', () => {
  it('Given no Authorization header, When checking access, Then the token is reported missing', async () => {
    const { guard, context } = setup({});

    const result = guard.canActivate(context);

    await expect(result).rejects.toThrow(UnauthorizedException);
  });

  it('Given a header that is not a Bearer one, When checking access, Then access is refused', async () => {
    const { guard, context } = setup({ authorization: 'Basic abc123' });

    const result = guard.canActivate(context);

    await expect(result).rejects.toThrow('Jeton manquant');
  });

  it('Given a Bearer header without token, When checking access, Then access is refused', async () => {
    const { guard, context } = setup({ authorization: 'Bearer ' });

    const result = guard.canActivate(context);

    await expect(result).rejects.toThrow('Jeton manquant');
  });

  it('Given a Bearer token, When checking access, Then the session is validated with that token', async () => {
    const { guard, auth, context } = setup({ authorization: 'Bearer abc123' });

    await guard.canActivate(context);

    expect(auth.validateSession).toHaveBeenCalledWith('abc123');
  });

  it('Given a valid session, When checking access, Then the user is attached to the request', async () => {
    const { guard, request, context } = setup({ authorization: 'Bearer abc123' });

    await guard.canActivate(context);

    expect(request.auth).toEqual({ userId: 1, sessionId: 9, roles: ['DELEGATOR'] });
  });

  it('Given a valid session, When checking access, Then access is granted', async () => {
    const { guard, context } = setup({ authorization: 'Bearer abc123' });

    const result = await guard.canActivate(context);

    expect(result).toBe(true);
  });

  it('Given an expired session, When checking access, Then the error is propagated', async () => {
    const { guard, auth, context } = setup({ authorization: 'Bearer abc123' });
    auth.validateSession.mockRejectedValue(new UnauthorizedException('Session invalide ou expirée'));

    const result = guard.canActivate(context);

    await expect(result).rejects.toThrow('Session invalide ou expirée');
  });
});
