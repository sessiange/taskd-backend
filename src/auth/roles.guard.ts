// Guard de rôles : à placer APRÈS AuthGuard (il lit req.auth)
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator.js';
import type { AuthUser, Role } from '../common/auth-user.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Rôles demandés par @Roles (sur la méthode, sinon sur la classe)
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true; // Pas de restriction

    // Rôles de l'utilisateur connecté
    const { auth } = context.switchToHttp().getRequest<{ auth?: AuthUser }>();
    const allowed = !!auth && auth.roles.some((r) => required.includes(r));
    if (!allowed) throw new ForbiddenException("Vous n'avez pas le rôle nécessaire pour cette action");
    return true;
  }
}
