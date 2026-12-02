// Service d'authentification : inscription, connexion (avec verrouillage), sessions
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService, rolesOf, toPublicUser } from '../users/users.service.js';
import type { AuthUser } from '../common/auth-user.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';

const MAX_FAILED_ATTEMPTS = 5;  // Échecs avant blocage
const LOCK_WINDOW_MINUTES = 15; // Fenêtre de comptage et durée du blocage
const SESSION_DAYS = 7;         // Inactivité maximale avant expiration de la session
const DAY_MS = 24 * 60 * 60 * 1000;

// Calcule l'empreinte SHA-256 d'un jeton (en base on ne garde jamais le jeton lui-même)
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  // ---------- Inscription ----------
  async register(dto: RegisterDto) {
    // Les deux mots de passe doivent correspondre
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('Les mots de passe ne correspondent pas');
    }

    // E-mail et nom d'utilisateur doivent être libres
    const conflict = await this.users.findConflict(dto.email, dto.username);
    if (conflict === 'email') throw new ConflictException('Cette adresse e-mail est déjà utilisée');
    if (conflict === 'username') throw new ConflictException("Ce nom d'utilisateur est déjà pris");

    // Hachage du mot de passe (coût 10)
    const passwordHash = await bcrypt.hash(dto.password, 10);

    try {
      // Création du compte et de ses sous-entités
      const user = await this.users.create({
        lastName: dto.lastName,
        firstName: dto.firstName,
        username: dto.username,
        profession: dto.profession,
        phoneNumber: dto.phoneNumber,
        email: dto.email,
        passwordHash,
        acceptCgu: dto.acceptCgu,
        roles: dto.roles,
      });
      return toPublicUser(user);
    } catch (error) {
      // Course entre deux inscriptions simultanées : la contrainte unique de la base tranche
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('E-mail ou nom d\'utilisateur déjà utilisé');
      }
      throw error;
    }
  }

  // ---------- Connexion ----------
  async login(dto: LoginDto) {
    // Message volontairement identique pour "inconnu" et "mauvais mot de passe"
    const invalid = new UnauthorizedException('Identifiant ou mot de passe incorrect');

    // Recherche par e-mail ou nom d'utilisateur
    const user = await this.users.findByIdentifier(dto.identifier);
    if (!user) throw invalid;

    // Compte bloqué après trop d'échecs récents ?
    await this.assertNotLocked(user.id);

    // Vérification du mot de passe
    const passwordOk = await bcrypt.compare(dto.password, user.passwordHash);

    // Échec : on enregistre une tentative sans session
    if (!passwordOk) {
      await this.prisma.loginAttempt.create({ data: { userId: user.id } });
      throw invalid;
    }

    // Compte suspendu : refus (sans compter comme un échec)
    if (user.isSuspended) throw new ForbiddenException('Ce compte est suspendu');

    // Succès : jeton aléatoire, on stocke seulement son empreinte
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS);

    // Une tentative réussie = une tentative AVEC session
    await this.prisma.loginAttempt.create({
      data: {
        userId: user.id,
        session: { create: { tokenHash: hashToken(token), invalidateSessionAt: expiresAt } },
      },
    });

    return { token, expiresAt, user: toPublicUser(user) };
  }

  // Lève une erreur 429 si 5 échecs ont eu lieu depuis moins de 15 minutes (et depuis la dernière réussite)
  private async assertNotLocked(userId: number): Promise<void> {
    const windowStart = new Date(Date.now() - LOCK_WINDOW_MINUTES * 60 * 1000);

    // Dernière connexion réussie : elle remet le compteur à zéro
    const lastSuccess = await this.prisma.loginAttempt.findFirst({
      where: { userId, session: { isNot: null } },
      orderBy: { attemptedAt: 'desc' },
      select: { attemptedAt: true },
    });

    // On compte les échecs depuis la date la plus récente entre la fenêtre et la dernière réussite
    const since =
      lastSuccess && lastSuccess.attemptedAt > windowStart ? lastSuccess.attemptedAt : windowStart;
    const failures = await this.prisma.loginAttempt.count({
      where: { userId, session: { is: null }, attemptedAt: { gt: since } },
    });

    if (failures >= MAX_FAILED_ATTEMPTS) {
      throw new HttpException(
        `Trop de tentatives. Réessayez dans ${LOCK_WINDOW_MINUTES} minutes.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  // ---------- Validation d'une session (appelée par AuthGuard à chaque requête) ----------
  async validateSession(token: string): Promise<AuthUser> {
    // Recherche de la session par empreinte du jeton
    const session = await this.prisma.session.findFirst({
      where: { tokenHash: hashToken(token) },
      include: { loginAttempt: { include: { user: { include: { delegator: true, collaborator: true } } } } },
    });

    // Inconnue, ou sans date d'expiration, ou expirée : 401
    if (!session || !session.invalidateSessionAt || session.invalidateSessionAt <= new Date()) {
      throw new UnauthorizedException('Session invalide ou expirée');
    }

    const user = session.loginAttempt.user;
    if (user.isSuspended) throw new ForbiddenException('Ce compte est suspendu');

    // Expiration glissante : chaque requête repousse l'expiration de 7 jours
    const now = new Date();
    await this.prisma.session.update({
      where: { id: session.id },
      data: { lastActivityAt: now, invalidateSessionAt: new Date(now.getTime() + SESSION_DAYS * DAY_MS) },
    });

    return { userId: user.id, sessionId: session.id, roles: rolesOf(user) };
  }

  // ---------- Déconnexion ----------
  async logout(sessionId: number): Promise<void> {
    // On invalide la session en fixant son expiration à maintenant
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { invalidateSessionAt: new Date() },
    });
  }

  // ---------- Utilisateur courant ----------
  async me(userId: number) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable');
    return toPublicUser(user);
  }
}
