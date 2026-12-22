# Image du back NestJS (à placer à la racine du dossier backend, à côté de package.json)

# ---------- Étape 1 : compilation ----------
FROM node:22-slim AS build
# Prisma a besoin d'OpenSSL
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm
WORKDIR /app
# On copie d'abord les fichiers de dépendances (meilleur cache Docker)
COPY package.json pnpm-lock.yaml ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile
# Puis le reste du code
COPY . .
# Génère le client Prisma puis compile NestJS vers dist/
RUN pnpm prisma generate && pnpm build

# ---------- Étape 2 : image finale ----------
FROM node:22-slim
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3001
# Applique les migrations puis démarre l'API
CMD ["sh", "-c", "pnpm prisma migrate deploy && node dist/main.js"]
