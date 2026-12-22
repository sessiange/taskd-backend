// Importe les décorateurs NestJS : Controller (déclare un contrôleur) et Get (route GET)
import { Controller, Get } from '@nestjs/common';

// Toutes les routes de cette classe commencent par /health
@Controller('health')
export class HealthController {
  // Répond aux requêtes GET /health
  @Get()
  // La méthode renvoie un objet avec un champ "status" de type texte
  check(): { status: string } {
    // NestJS transforme cet objet en JSON, avec le code 200
    return { status: 'ok' };
  }
}