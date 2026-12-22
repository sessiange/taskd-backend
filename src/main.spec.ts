// Active les métadonnées nécessaires aux décorateurs de conversion
import 'reflect-metadata';
// Outils de test de Vitest (vi sert à créer des faux objets)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Erreur HTTP 400 et validateur global attendus
import { BadRequestException, ValidationPipe } from '@nestjs/common';
// Éléments du projet servant à éprouver le validateur global
import { AppModule } from './app.module.js';
import { LoginDto } from './auth/dto/login.dto.js';
import { PaginationDto } from './common/pagination.js';

// Faux NestFactory partagé (vi.hoisted : créé avant les imports pour survivre aux rechargements)
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@nestjs/core', () => ({ NestFactory: { create } }));
// Remplace le module racine : on ne démarre pas toute l'application
vi.mock('./app.module.js', () => ({ AppModule: class {} }));

// Fausse application renvoyée par NestFactory.create
function buildApp() {
  return { enableCors: vi.fn(), useGlobalPipes: vi.fn(), listen: vi.fn().mockResolvedValue(undefined) };
}

// Variables d'environnement d'origine, remises en place après chaque test
const saved = { FRONT_URL: process.env['FRONT_URL'], PORT: process.env['PORT'] };

// Prépare la fausse application avant chaque test
let app = buildApp();
beforeEach(() => {
  app = buildApp();
  create.mockReset();
  create.mockResolvedValue(app);
});

// Restaure l'environnement après chaque test
afterEach(() => {
  if (saved.FRONT_URL === undefined) delete process.env['FRONT_URL'];
  else process.env['FRONT_URL'] = saved.FRONT_URL;
  if (saved.PORT === undefined) delete process.env['PORT'];
  else process.env['PORT'] = saved.PORT;
});

// Lance main.ts comme le ferait node, avec les variables demandées
async function boot(env: { FRONT_URL?: string; PORT?: string } = {}): Promise<void> {
  // Variables absentes par défaut, puis celles du test
  delete process.env['FRONT_URL'];
  delete process.env['PORT'];
  if (env.FRONT_URL !== undefined) process.env['FRONT_URL'] = env.FRONT_URL;
  if (env.PORT !== undefined) process.env['PORT'] = env.PORT;
  // Recharge main.ts pour qu'il s'exécute de nouveau, puis laisse finir le démarrage asynchrone
  vi.resetModules();
  await import('./main.js');
  await new Promise((resolve) => setTimeout(resolve, 0));
}

// Récupère le validateur global enregistré par main.ts
function globalPipe(): ValidationPipe {
  return app.useGlobalPipes.mock.calls[0]?.[0] as ValidationPipe;
}

// Démarrage du serveur
describe('TECH-04 main', () => {
  it('Given the root module, When the server boots, Then the application is created from it', async () => {
    const env = {};

    await boot(env);

    expect(create).toHaveBeenCalledWith(AppModule);
  });

  it('Given no FRONT_URL, When the server boots, Then only the local front is allowed by CORS', async () => {
    const env = {};

    await boot(env);

    expect(app.enableCors).toHaveBeenCalledWith({ origin: ['http://localhost:3000'] });
  });

  it('Given several addresses in FRONT_URL, When the server boots, Then each one is allowed and trimmed', async () => {
    const env = { FRONT_URL: 'https://a.example , https://b.example' };

    await boot(env);

    expect(app.enableCors).toHaveBeenCalledWith({ origin: ['https://a.example', 'https://b.example'] });
  });

  it('Given no PORT, When the server boots, Then it listens on 3001 on every interface', async () => {
    const env = {};

    await boot(env);

    expect(app.listen).toHaveBeenCalledWith(3001, '0.0.0.0');
  });

  it('Given PORT set to 3021, When the server boots, Then it listens on that port', async () => {
    const env = { PORT: '3021' };

    await boot(env);

    expect(app.listen).toHaveBeenCalledWith(3021, '0.0.0.0');
  });

  it('Given a body with an unknown field, When the global pipe validates it, Then it is refused', async () => {
    await boot();

    const result = globalPipe().transform({ identifier: 'ada', password: 'x', extra: 1 }, { type: 'body', metatype: LoginDto });

    await expect(result).rejects.toThrow(BadRequestException);
  });

  it('Given a valid body, When the global pipe validates it, Then it is accepted as a class instance', async () => {
    await boot();

    const result = await globalPipe().transform({ identifier: 'ada', password: 'x' }, { type: 'body', metatype: LoginDto });

    expect(result).toBeInstanceOf(LoginDto);
  });

  it('Given the text 2 as page in the query, When the global pipe validates it, Then the page becomes the number 2', async () => {
    await boot();

    const result = (await globalPipe().transform({ page: '2' }, { type: 'query', metatype: PaginationDto })) as PaginationDto;

    expect(result.page).toBe(2);
  });
});
