// Point d'entrée : démarre le serveur NestJS
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  // Crée l'application à partir du module racine
  const app = await NestFactory.create(AppModule);

  // Autorise le front Next.js (port 3000) à appeler l'API
  app.enableCors({ origin: 'http://localhost:3000' });

  // Validation globale des DTO (corps et paramètres de requête)
  // whitelist : retire les champs inconnus ; forbidNonWhitelisted : les refuse (400)
  // transform : convertit les types (ex : "2" en nombre 2 dans les query strings)
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  // Port 3001 pour le backend NestJS (le front Next.js tourne sur le port 3000)
  await app.listen(3001);
}

void bootstrap();
