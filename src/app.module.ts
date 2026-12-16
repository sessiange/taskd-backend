// Module racine : assemble tous les modules de l'application
import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { SkillsModule } from './skills/skills.module.js';
import { ProfileModule } from './profile/profile.module.js';
import { OffersModule } from './offers/offers.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { TrackingModule } from './tracking/tracking.module.js';
import { FilesModule } from './files/files.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { QuizModule } from './quiz/quiz.module.js';
import { HealthController } from './health/health.controller.js';
@Module({
  imports: [
    PrismaModule,       // Accès base de données (global)
    UsersModule,        // Comptes utilisateurs
    AuthModule,         // Inscription, connexion, sessions, guards
    SkillsModule,       // Référentiel de compétences
    ProfileModule,      // Profils métier et CV du collaborateur
    OffersModule,       // Offres du délégueur
    TasksModule,        // Tâches (création, publication, liste publique)
    ApplicationsModule, // Candidatures et sélection
    TrackingModule,      // Suivi : démarrer, livrer, valider, litige
    FilesModule,         // Pièces jointes
    ReviewsModule,       // Avis, notes, profil public
    NotificationsModule, // Notifications
    MessagesModule,      // Messagerie
    PaymentsModule,      // Historique des paiements (simulation)
    QuizModule,          // Quiz de qualification
  ],
  controllers: [HealthController], 
})
export class AppModule {}
