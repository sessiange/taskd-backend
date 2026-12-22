// Service utilisateurs : accès aux comptes (lecture et création)
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Role } from '../common/auth-user.js';

// Un utilisateur chargé avec ses sous-entités (délégueur / collaborateur)
export type UserWithRoles = Prisma.UserGetPayload<{ include: { delegator: true; collaborator: true } }>;

// Données nécessaires à la création d'un compte
export interface CreateUserInput {
  lastName: string;
  firstName: string;
  username: string;
  profession: string;
  phoneNumber: string;
  email: string;
  passwordHash: string;
  acceptCgu: boolean;
  roles: Role[]; // DELEGATOR et/ou COLLABORATOR
}

// Déduit les rôles d'un utilisateur depuis ses sous-entités et le drapeau admin
export function rolesOf(user: UserWithRoles): Role[] {
  const roles: Role[] = [];
  if (user.delegator) roles.push('DELEGATOR');
  if (user.collaborator) roles.push('COLLABORATOR');
  if (user.isAdmin) roles.push('ADMIN');
  return roles;
}

// Version de l'utilisateur sans données sensibles (jamais de passwordHash dans les réponses)
export function toPublicUser(user: UserWithRoles) {
  return {
    id: user.id,
    lastName: user.lastName,
    firstName: user.firstName,
    username: user.username,
    profession: user.profession,
    phoneNumber: user.phoneNumber,
    email: user.email,
    roles: rolesOf(user),
  };
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  // Cherche un utilisateur par e-mail (déjà en minuscules)
  findByEmail(email: string): Promise<UserWithRoles | null> {
    return this.prisma.user.findUnique({
      where: { email },
      include: { delegator: true, collaborator: true },
    });
  }

  // Cherche par identifiant de connexion : e-mail OU nom d'utilisateur
  findByIdentifier(identifier: string): Promise<UserWithRoles | null> {
    const value = identifier.trim();
    return this.prisma.user.findFirst({
      where: { OR: [{ email: value.toLowerCase() }, { username: value }] },
      include: { delegator: true, collaborator: true },
    });
  }

  // Cherche un utilisateur par son id
  findById(id: number): Promise<UserWithRoles | null> {
    return this.prisma.user.findUnique({
      where: { id },
      include: { delegator: true, collaborator: true },
    });
  }

  // Vérifie si un e-mail ou un nom d'utilisateur est déjà pris (renvoie le champ en conflit)
  async findConflict(email: string, username: string): Promise<'email' | 'username' | null> {
    const found = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true },
    });
    if (!found) return null;
    // Si l'e-mail trouvé est le nôtre, le conflit vient de l'e-mail, sinon du nom d'utilisateur
    return found.email === email ? 'email' : 'username';
  }

  // Crée l'utilisateur et, dans la même requête, ses sous-entités selon les rôles choisis
  create(input: CreateUserInput): Promise<UserWithRoles> {
    return this.prisma.user.create({
      data: {
        lastName: input.lastName,
        firstName: input.firstName,
        username: input.username,
        profession: input.profession,
        phoneNumber: input.phoneNumber,
        email: input.email,
        passwordHash: input.passwordHash,
        acceptCgu: input.acceptCgu,
        // Sous-entité délégueur seulement si ce rôle est demandé
        ...(input.roles.includes('DELEGATOR') ? { delegator: { create: {} } } : {}),
        // Sous-entité collaborateur seulement si ce rôle est demandé
        ...(input.roles.includes('COLLABORATOR') ? { collaborator: { create: {} } } : {}),
      },
      include: { delegator: true, collaborator: true },
    });
  }
}
