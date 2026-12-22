// Types liés à l'utilisateur connecté (posé sur la requête par AuthGuard)

// Rôles possibles : se déduisent des sous-entités et du drapeau administrateur
export type Role = 'DELEGATOR' | 'COLLABORATOR' | 'ADMIN';

// Ce que le guard met dans req.auth
export interface AuthUser {
  userId: number;    // id de l'utilisateur
  sessionId: number; // id de la session courante
  roles: Role[];     // rôles de l'utilisateur
}
