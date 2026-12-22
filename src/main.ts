// Point d'entrée : démarre le serveur NestJS
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  // Crée l'application à partir du module racine
  const app = await NestFactory.create(AppModule);

  // Origines autorisées : FRONT_URL peut contenir plusieurs adresses séparées par des virgules
  // En local : http://localhost:3000 ; en production : l'adresse publique du front
  const origins = (process.env['FRONT_URL'] ?? 'http://localhost:3000').split(',').map((o) => o.trim());
  app.enableCors({ origin: origins });

  // Validation globale des DTO (corps et paramètres de requête)
  // whitelist : retire les champs inconnus ; forbidNonWhitelisted : les refuse (400)
  // transform : convertit les types (ex : "2" en nombre 2 dans les query strings)
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  // Port : variable PORT, sinon 3001 (le front utilise 3000)
  await app.listen(Number(process.env['PORT'] ?? 3001), '0.0.0.0');
}

void bootstrap();
