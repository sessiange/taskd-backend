# TaskD : backend

API de la plateforme **TaskD**, une plateforme web de délégation de tâches (projet IWEY Sprint Créatif, ESCAE BÉNIN, groupe 11).

Un **délégueur** publie des offres et des tâches, des **collaborateurs** postulent, le délégueur en sélectionne, le travail est suivi, livré, validé puis payé (paiement simulé). Un **administrateur** gère le référentiel de compétences et tranche les litiges.

## Technologies

| Rôle | Outil |
| --- | --- |
| Framework | NestJS 12 (TypeScript, ESM : imports relatifs en `.js`) |
| Base de données | PostgreSQL + Prisma 6 |
| Gestionnaire de paquets | pnpm |
| Tests | Vitest (couverture V8) |
| Lint | oxlint |
| Déploiement | Docker + GitHub Actions (kit `taskd-kit-ci`) |

La version de Node est fixée dans `.nvmrc`, celle de pnpm dans `packageManager` (`package.json`).

## Démarrage en local

```bash
# 1. Installer les dépendances
pnpm install

# 2. Créer le fichier d'environnement à partir du modèle, puis l'adapter
cp .env.example .env

# 3. Générer le client Prisma et appliquer les migrations
pnpm exec prisma generate
pnpm exec prisma migrate deploy

# 4. Lancer le serveur en mode développement
pnpm start:dev
```

Le serveur écoute sur `http://localhost:3001` par défaut. Vérification : `GET /health` doit répondre `{"status":"ok"}`.

### Variables d'environnement

| Variable | Rôle | Valeur par défaut |
| --- | --- | --- |
| `DATABASE_URL` | Connexion PostgreSQL (lue par Prisma) | à renseigner dans `.env` |
| `PORT` | Port d'écoute du serveur | `3001` |
| `FRONT_URL` | Adresse(s) du frontend autorisées par CORS, séparées par des virgules | `http://localhost:3000` |
| `UPLOAD_DIR` | Dossier de stockage des pièces jointes | `uploads` |

Les fichiers `.env` et le dossier `uploads/` ne sont jamais versionnés.

## Scripts

| Commande | Effet |
| --- | --- |
| `pnpm start:dev` | Serveur avec rechargement automatique |
| `pnpm build` | Compilation |
| `pnpm test` | Lance les tests |
| `pnpm test:coverage` | Tests + couverture (seuils : 80 % lignes, 75 % branches, 80 % fonctions) |
| `pnpm typecheck` | Vérification des types |
| `pnpm lint` | Analyse du code avec oxlint |

## Structure

```
src/
├── main.ts              Démarrage : CORS, validation globale, port
├── app.module.ts        Module racine
├── auth/                Inscription, connexion, sessions, gardes (AuthGuard, RolesGuard)
├── users/               Comptes utilisateurs
├── skills/              Référentiel de compétences (admin)
├── profile/             Profils métier et CV du collaborateur
├── offers/              Offres du délégueur + parcours public (marketplace)
├── tasks/               Création, publication, annulation, liste publique
├── applications/        Candidatures, sélection, confirmation
├── tracking/            Suivi : démarrer, avancement, livrer, valider, clôturer, litiges
├── files/               Pièces jointes des tâches
├── quiz/                Quiz de qualification d'une tâche
├── reviews/             Avis et profil public d'un collaborateur
├── messages/            Messagerie entre utilisateurs
├── notifications/       Notifications
├── payments/            Historique des paiements (simulation : séquestre puis paiement)
├── health/              Route de santé
├── prisma/              Connexion à la base
└── common/              Pagination, utilitaires, statuts d'offre, notify, expiration des sélections
```

Chaque module suit le même schéma : `*.controller.ts` (routes), `*.service.ts` (logique), `dto/` (validation des données reçues), `*.module.ts` (assemblage).

## Rôles et accès

Trois rôles : `DELEGATOR`, `COLLABORATOR`, `ADMIN`. À l'inscription, on peut choisir `DELEGATOR` et/ou `COLLABORATOR` ; le rôle `ADMIN` ne peut pas être demandé.

L'authentification se fait avec un jeton de session envoyé dans l'en-tête `Authorization: Bearer <jeton>` (obtenu par `POST /auth/login`). Les routes restreintes utilisent `@Roles(...)`.

## Routes principales

| Domaine | Routes |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Compétences | `GET /skills`, `POST /skills` (admin), `PATCH /skills/:id` (admin) |
| Profil (collaborateur) | `GET /profile/me`, `PUT /profile/job-profiles`, `PUT /profile/cv` |
| Offres (délégueur) | `POST /offers`, `GET /offers`, `GET /offers/:id`, `PATCH /offers/:id` |
| Marketplace | `GET /marketplace/offers`, `GET /marketplace/offers/:id` |
| Tâches | `POST /offers/:offerId/tasks`, `GET /tasks`, `GET /tasks/:id`, `PATCH /tasks/:id`, `POST /tasks/:id/publish`, `POST /tasks/:id/cancel` |
| Candidatures | `POST /tasks/:taskId/applications`, `GET /applications/me`, `POST /applications/:taskId/withdraw`, `/confirm`, `/decline`, `GET /tasks/:taskId/applications`, `POST /tasks/:taskId/applications/:collaboratorId/accept`, `/refuse` |
| Suivi | `GET /tracking/mine`, `POST /tasks/:id/start`, `PATCH /tasks/:id/progress`, `POST /tasks/:id/deliver`, `/validate`, `/close`, `/dispute`, `POST /tasks/:id/resolve` (admin) |
| Fichiers | `POST /tasks/:taskId/files`, `GET /tasks/:taskId/files`, `GET /files/:id/download`, `DELETE /files/:id` |
| Quiz | `PUT /tasks/:taskId/quiz`, `GET /tasks/:taskId/quiz`, `POST /tasks/:taskId/quiz/submit`, `GET /tasks/:taskId/quiz/attempts` |
| Avis | `POST /tasks/:taskId/reviews`, `GET /users/:id/reviews`, `GET /collaborators/:id` |
| Messages | `POST /messages`, `GET /messages/conversations`, `GET /messages/unread-count`, `GET /messages/with/:userId` |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/read-all`, `POST /notifications/:id/read` |
| Paiements | `GET /payments/mine` |
| Santé | `GET /health` |

Les listes sont paginées avec `?page=` (10 éléments par page, 5 pour la liste des offres du délégueur) et renvoient `{ data, meta: { page, pageSize, total, totalPages } }`.

## Tests

Les tests unitaires couvrent les services, les contrôleurs (arguments transmis, rôles, gardes, codes HTTP), les DTO (règles de validation), `main.ts` et `PrismaService`. Aucun test n'a besoin d'une vraie base : Prisma est remplacé par de faux objets.

Les modules `*.module.ts` sont exclus de la couverture, car ils ne contiennent que des déclarations d'assemblage.

Conventions imposées par le kit de déploiement (vérifiées par `bash deploy/deploy.sh check`) :

- `describe('US-xx ...')` en haut de chaque fichier (identifiant de user story) ;
- titres de test en anglais : `Given ..., When ..., Then ...` ;
- un seul `expect(` par test ;
- trois blocs (Given / When / Then) séparés par une ligne vide ;
- pas de `.only`, `.skip` ni `.todo`.

## Déploiement

Le déploiement est automatique avec GitHub Actions (`.github/workflows/pipeline.yml`) :

| Événement | Ce qui se passe |
| --- | --- |
| Pull request vers `develop` ou `main` | Vérifications seulement : lint, types, tests + couverture, build, build Docker |
| Push sur `develop` | Vérifications, puis déploiement **dev** (port 3021) |
| Fusion dans `main` | Vérifications, puis déploiement **prod** (port 3023) |

Le déploiement construit l'image Docker, l'envoie au serveur, applique les migrations Prisma, démarre le conteneur et contrôle `/health` (retour automatique en arrière en cas d'échec). En prod, une sauvegarde de la base est faite avant la migration (dossier `backups/` sur le serveur).

Fichiers concernés : `deploy/deploy.env` (groupe, ports), `deploy/deploy.sh`, `deploy/compose.yml`, `deploy/Dockerfile.backend`.

### Secrets GitHub nécessaires

`SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`, `DB_PASSWORD_DEV`, `DB_PASSWORD_PROD`.

Ne jamais écrire ces valeurs dans le dépôt, un message ou une capture d'écran.

### Environnements

| | Dev | Prod |
| --- | --- | --- |
| Branche | `develop` | `main` |
| Port | 3021 | 3023 |
| Dossier serveur | `~/groupe-11/backend/dev` | `~/groupe-11/backend/prod` |

Le serveur est partagé avec d'autres groupes : ne pas toucher à leurs conteneurs ni au pare-feu.

## Flux de travail Git

1. Travailler sur une branche, tester en local : `pnpm test:coverage`, `pnpm typecheck`, `pnpm lint`, `bash deploy/deploy.sh check`.
2. Fusionner dans `develop` : le pipeline déploie le dev.
3. Quand le dev est validé, ouvrir une pull request `develop` → `main` : sa fusion déploie la prod.

## Points connus

- Les ports 3020 à 3023 sont bloqués depuis l'extérieur par le pare-feu de l'hébergeur (ils répondent sur le serveur lui-même). L'administrateur doit les ouvrir.
- Les paiements sont une **simulation** : le séquestre passe de `ESCROW` à `PAID` à la validation, sans prélèvement réel.
- Règles marquées « hypothèse » dans le code, à confirmer avec le cahier des charges : complétude du profil (au moins un profil métier et un CV), fourchette de budget d'une tâche par rapport à celle de son offre.
- Dans `SetJobProfilesDto`, un titre composé uniquement d'espaces est accepté (le nettoyage `@Trim()` ne s'applique pas aux éléments d'un tableau).
