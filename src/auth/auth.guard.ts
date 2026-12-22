// Guard d'authentification : exige un jeton "Authorization: Bearer <jeton>" valide
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import type { AuthUser } from '../common/auth-user.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Récupère la requête HTTP
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      auth?: AuthUser;
    }>();

    // Lit l'en-tête Authorization
    const header = req.headers['authorization'] ?? '';
    const [type, token] = header.split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException('Jeton manquant');

    // Valide la session et la rattache à la requête pour les contrôleurs
    req.auth = await this.auth.validateSession(token);
    return true;
  }
}
