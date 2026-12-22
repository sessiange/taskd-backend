// Décorateur @Roles('DELEGATOR') : indique quels rôles peuvent appeler une route
import { SetMetadata } from '@nestjs/common';
import type { Role } from '../common/auth-user.js';

export const ROLES_KEY = 'roles';
// Au moins un des rôles listés est requis
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
