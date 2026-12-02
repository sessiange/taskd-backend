// Décorateur @CurrentUser() : donne l'utilisateur connecté (posé par AuthGuard) au contrôleur
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthUser } from '../common/auth-user.js';

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthUser => {
  const req = context.switchToHttp().getRequest<{ auth: AuthUser }>();
  return req.auth;
});
