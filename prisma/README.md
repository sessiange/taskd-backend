# TaskD backend : src v2

1. Sauvegarde ton ancien `src/` et `prisma/schema.prisma`, puis remplace-les par ceux de ce dossier.
2. Migration (la base de dev peut être réinitialisée, les enums et types changent) :
   pnpm prisma migrate reset      (efface les données de dev)
   pnpm prisma migrate dev --name v2-cdc
   pnpm prisma generate
3. pnpm start:dev  (API sur http://localhost:3001)
4. Passer un compte en administrateur (pour gérer les compétences) :
   docker exec -it taskd-db psql -U <user> -d taskd_db -c "UPDATE users SET is_admin = true WHERE email = 'toi@mail.com';"
   puis te reconnecter (les rôles sont relus à chaque requête, pas besoin de reconnexion en fait).
Aucune nouvelle dépendance.
