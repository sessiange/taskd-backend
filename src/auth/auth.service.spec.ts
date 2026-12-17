// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Erreurs HTTP que le service peut lever
import { BadRequestException, ConflictException, ForbiddenException, HttpException, UnauthorizedException } from '@nestjs/common';
// Sert à fabriquer l'erreur "valeur déjà utilisée" de Prisma
import { Prisma } from '@prisma/client';
// Sert à préparer un mot de passe haché
import * as bcrypt from 'bcryptjs';
// Classe testée
import { AuthService } from './auth.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
// Remplace le fichier des utilisateurs : il aura ses propres tests
vi.mock('../users/users.service.js', () => ({
  UsersService: class {},
  toPublicUser: (user: { id: number }) => ({ id: user.id }),
  rolesOf: () => ['DELEGATOR'],
}));

// Mot de passe haché (coût 4 : plus rapide pour les tests)
const passwordHash = bcrypt.hashSync('Secret123!', 4);
// Utilisateur fictif actif
const activeUser = { id: 1, passwordHash, isSuspended: false };
// Utilisateur fictif suspendu
const suspendedUser = { ...activeUser, isSuspended: true };

// Données d'inscription valides
const registerDto = {
  lastName: 'Doe', firstName: 'Ada', username: 'ada', profession: 'Dev', phoneNumber: '0100000000',
  email: 'ada@example.com', password: 'Secret123!', confirmPassword: 'Secret123!', acceptCgu: true, roles: [],
};
// Données de connexion valides
const loginDto = { identifier: 'ada', password: 'Secret123!' };

// Crée un service neuf avec des faux objets, pour que les tests restent indépendants
function setup() {
  // Fausses méthodes de la base de données
  const prisma = {
    loginAttempt: { create: vi.fn(), findFirst: vi.fn().mockResolvedValue(null), count: vi.fn().mockResolvedValue(0) },
    session: { findFirst: vi.fn(), update: vi.fn() },
  };
  // Fausses méthodes du service des utilisateurs
  const users = {
    findConflict: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue(activeUser),
    findByIdentifier: vi.fn().mockResolvedValue(activeUser),
    findById: vi.fn().mockResolvedValue(activeUser),
  };
  // Le service réel, branché sur les faux objets
  const service = new AuthService(prisma as never, users as never);
  return { service, prisma, users };
}

// Session encore valable, expirant dans une minute
function sessionFor(user: typeof activeUser) {
  return { id: 9, invalidateSessionAt: new Date(Date.now() + 60_000), loginAttempt: { user } };
}

// Inscription
describe('US-03 AuthService.register', () => {
  it('Given different passwords, When registering, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.register({ ...registerDto, confirmPassword: 'other' });

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given a used email, When registering, Then a conflict is raised', async () => {
    const { service, users } = setup();
    users.findConflict.mockResolvedValue('email');

    const result = service.register(registerDto);

    await expect(result).rejects.toThrow('Cette adresse e-mail est déjà utilisée');
  });

  it('Given a used username, When registering, Then a conflict is raised', async () => {
    const { service, users } = setup();
    users.findConflict.mockResolvedValue('username');

    const result = service.register(registerDto);

    await expect(result).rejects.toThrow("Ce nom d'utilisateur est déjà pris");
  });

  it('Given valid data, When registering, Then the public user is returned', async () => {
    const { service } = setup();

    const result = await service.register(registerDto);

    expect(result).toEqual({ id: 1 });
  });

  it('Given a concurrent registration, When the database refuses it, Then a conflict is raised', async () => {
    const { service, users } = setup();
    users.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '6' }));

    const result = service.register(registerDto);

    await expect(result).rejects.toThrow(ConflictException);
  });

  it('Given an unknown database error, When registering, Then it is propagated', async () => {
    const { service, users } = setup();
    users.create.mockRejectedValue(new Error('db down'));

    const result = service.register(registerDto);

    await expect(result).rejects.toThrow('db down');
  });
});

// Connexion
describe('US-05 AuthService.login', () => {
  it('Given an unknown identifier, When logging in, Then access is refused', async () => {
    const { service, users } = setup();
    users.findByIdentifier.mockResolvedValue(null);

    const result = service.login(loginDto);

    await expect(result).rejects.toThrow(UnauthorizedException);
  });

  it('Given five recent failures, When logging in, Then the account is locked', async () => {
    const { service, prisma } = setup();
    prisma.loginAttempt.count.mockResolvedValue(5);

    const result = service.login(loginDto);

    await expect(result).rejects.toThrow(HttpException);
  });

  it('Given a recent success, When logging in, Then failures are counted from that date', async () => {
    const { service, prisma } = setup();
    const attemptedAt = new Date();
    prisma.loginAttempt.findFirst.mockResolvedValue({ attemptedAt });

    await service.login(loginDto);

    expect(prisma.loginAttempt.count).toHaveBeenCalledWith({
      where: { userId: 1, session: { is: null }, attemptedAt: { gt: attemptedAt } },
    });
  });

  it('Given a wrong password, When logging in, Then the failure is recorded', async () => {
    const { service, prisma } = setup();

    await service.login({ ...loginDto, password: 'wrong' }).catch(() => undefined);

    expect(prisma.loginAttempt.create).toHaveBeenCalledWith({ data: { userId: 1 } });
  });

  it('Given a wrong password, When logging in, Then access is refused', async () => {
    const { service } = setup();

    const result = service.login({ ...loginDto, password: 'wrong' });

    await expect(result).rejects.toThrow(UnauthorizedException);
  });

  it('Given a suspended account, When logging in, Then access is forbidden', async () => {
    const { service, users } = setup();
    users.findByIdentifier.mockResolvedValue(suspendedUser);

    const result = service.login(loginDto);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given valid credentials, When logging in, Then a random token is returned', async () => {
    const { service } = setup();

    const result = await service.login(loginDto);

    expect(result.token).toMatch(/^[0-9a-f]{64}$/);
  });
});

// Sessions et utilisateur courant
describe('TECH-02 AuthService sessions', () => {
  it('Given an unknown token, When validating it, Then access is refused', async () => {
    const { service, prisma } = setup();
    prisma.session.findFirst.mockResolvedValue(null);

    const result = service.validateSession('token');

    await expect(result).rejects.toThrow(UnauthorizedException);
  });

  it('Given a suspended user, When validating the session, Then access is forbidden', async () => {
    const { service, prisma } = setup();
    prisma.session.findFirst.mockResolvedValue(sessionFor(suspendedUser));

    const result = service.validateSession('token');

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a valid session, When validating it, Then the current user is returned', async () => {
    const { service, prisma } = setup();
    prisma.session.findFirst.mockResolvedValue(sessionFor(activeUser));

    const result = await service.validateSession('token');

    expect(result).toEqual({ userId: 1, sessionId: 9, roles: ['DELEGATOR'] });
  });

  it('Given an open session, When logging out, Then it expires now', async () => {
    const { service, prisma } = setup();

    await service.logout(9);

    expect(prisma.session.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { invalidateSessionAt: expect.any(Date) } });
  });

  it('Given an existing user, When asking who am I, Then the public user is returned', async () => {
    const { service } = setup();

    const result = await service.me(1);

    expect(result).toEqual({ id: 1 });
  });

  it('Given a deleted user, When asking who am I, Then access is refused', async () => {
    const { service, users } = setup();
    users.findById.mockResolvedValue(null);

    const result = service.me(1);

    await expect(result).rejects.toThrow(UnauthorizedException);
  });
});
