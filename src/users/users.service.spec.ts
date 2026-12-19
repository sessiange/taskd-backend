// Outils de test de Vitest (vi sert à créer des faux objets)
import { describe, expect, it, vi } from 'vitest';
// Classe et fonctions testées
import { UsersService, rolesOf, toPublicUser } from './users.service.js';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

// Fabrique un utilisateur fictif ; les champs passés en paramètre remplacent ceux par défaut
function buildUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    lastName: 'Doe',
    firstName: 'Ada',
    username: 'ada',
    profession: 'Dev',
    phoneNumber: '0100000000',
    email: 'ada@example.com',
    passwordHash: 'secret-hash',
    isAdmin: false,
    delegator: null,
    collaborator: null,
    ...overrides,
  } as never;
}

// Données de création d'un compte, avec les rôles demandés
function buildInput(roles: string[]) {
  return {
    lastName: 'Doe', firstName: 'Ada', username: 'ada', profession: 'Dev', phoneNumber: '0100000000',
    email: 'ada@example.com', passwordHash: 'hash', acceptCgu: true, roles,
  } as never;
}

// Crée un service neuf avec une fausse base de données
function setup() {
  // Fausses méthodes de la table user
  const prisma = { user: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() } };
  // Le service réel, branché sur la fausse base
  const service = new UsersService(prisma as never);
  return { service, prisma };
}

// Calcul des rôles
describe('US-03 rolesOf', () => {
  it('Given a delegator profile, When computing roles, Then DELEGATOR is returned', () => {
    const user = buildUser({ delegator: {} });

    const result = rolesOf(user);

    expect(result).toEqual(['DELEGATOR']);
  });

  it('Given both profiles and the admin flag, When computing roles, Then all three roles are returned', () => {
    const user = buildUser({ delegator: {}, collaborator: {}, isAdmin: true });

    const result = rolesOf(user);

    expect(result).toEqual(['DELEGATOR', 'COLLABORATOR', 'ADMIN']);
  });

  it('Given no profile and no admin flag, When computing roles, Then no role is returned', () => {
    const user = buildUser();

    const result = rolesOf(user);

    expect(result).toEqual([]);
  });
});

// Version publique de l'utilisateur
describe('US-03 toPublicUser', () => {
  it('Given a user with a password hash, When making it public, Then the hash is removed', () => {
    const user = buildUser();

    const result = toPublicUser(user);

    expect(result).not.toHaveProperty('passwordHash');
  });

  it('Given a collaborator, When making it public, Then the identity fields and roles are kept', () => {
    const user = buildUser({ collaborator: {} });

    const result = toPublicUser(user);

    expect(result).toEqual({
      id: 1, lastName: 'Doe', firstName: 'Ada', username: 'ada', profession: 'Dev',
      phoneNumber: '0100000000', email: 'ada@example.com', roles: ['COLLABORATOR'],
    });
  });
});

// Recherches
describe('US-05 UsersService lookups', () => {
  it('Given an email, When searching by email, Then the user is looked up by that email', async () => {
    const { service, prisma } = setup();

    await service.findByEmail('ada@example.com');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'ada@example.com' },
      include: { delegator: true, collaborator: true },
    });
  });

  it('Given an identifier with spaces and capitals, When searching, Then it is trimmed and tried as email and username', async () => {
    const { service, prisma } = setup();

    await service.findByIdentifier('  Ada@Example.COM ');

    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { OR: [{ email: 'ada@example.com' }, { username: 'Ada@Example.COM' }] },
      include: { delegator: true, collaborator: true },
    });
  });

  it('Given an id, When searching by id, Then the user is looked up by that id', async () => {
    const { service, prisma } = setup();

    await service.findById(7);

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 7 },
      include: { delegator: true, collaborator: true },
    });
  });
});

// Détection des conflits à l'inscription
describe('US-03 UsersService.findConflict', () => {
  it('Given nobody with these values, When checking conflicts, Then null is returned', async () => {
    const { service, prisma } = setup();
    prisma.user.findFirst.mockResolvedValue(null);

    const result = await service.findConflict('ada@example.com', 'ada');

    expect(result).toBeNull();
  });

  it('Given a user with the same email, When checking conflicts, Then the email is reported', async () => {
    const { service, prisma } = setup();
    prisma.user.findFirst.mockResolvedValue({ email: 'ada@example.com' });

    const result = await service.findConflict('ada@example.com', 'ada');

    expect(result).toBe('email');
  });

  it('Given a user with another email but the same username, When checking conflicts, Then the username is reported', async () => {
    const { service, prisma } = setup();
    prisma.user.findFirst.mockResolvedValue({ email: 'other@example.com' });

    const result = await service.findConflict('ada@example.com', 'ada');

    expect(result).toBe('username');
  });
});

// Création de compte
describe('US-03 UsersService.create', () => {
  it('Given both roles, When creating a user, Then both profiles are created', async () => {
    const { service, prisma } = setup();

    await service.create(buildInput(['DELEGATOR', 'COLLABORATOR']));

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ delegator: { create: {} }, collaborator: { create: {} } }),
      }),
    );
  });

  it('Given no role, When creating a user, Then no profile is created', async () => {
    const { service, prisma } = setup();

    await service.create(buildInput([]));

    const data = prisma.user.create.mock.calls[0][0].data;
    expect(Object.keys(data)).toEqual([
      'lastName', 'firstName', 'username', 'profession', 'phoneNumber', 'email', 'passwordHash', 'acceptCgu',
    ]);
  });
});
