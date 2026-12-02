/*
  Warnings:

  - The values [COMPLETED] on the enum `TaskStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to alter the column `agreed_amount` on the `applications` table. The data in that column could be lost. The data in that column will be cast from `Decimal(12,2)` to `Integer`.
  - You are about to alter the column `min_budget_offer` on the `offers` table. The data in that column could be lost. The data in that column will be cast from `Decimal(12,2)` to `Integer`.
  - You are about to alter the column `max_budget_offer` on the `offers` table. The data in that column could be lost. The data in that column will be cast from `Decimal(12,2)` to `Integer`.
  - You are about to alter the column `min_budget_task` on the `tasks` table. The data in that column could be lost. The data in that column will be cast from `Decimal(12,2)` to `Integer`.
  - You are about to alter the column `max_budget_task` on the `tasks` table. The data in that column could be lost. The data in that column will be cast from `Decimal(12,2)` to `Integer`.
  - The `required_level_task` column on the `tasks` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - A unique constraint covering the columns `[offer_id,name_task]` on the table `tasks` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "RequiredLevel" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'CONFIRMED', 'EXPERT');

-- AlterEnum
BEGIN;
CREATE TYPE "TaskStatus_new" AS ENUM ('DRAFT', 'PUBLISHED', 'SELECTING', 'ASSIGNED', 'IN_PROGRESS', 'DELIVERED', 'VALIDATED', 'DISPUTED', 'CLOSED', 'CANCELLED');
ALTER TABLE "public"."tasks" ALTER COLUMN "status_task" DROP DEFAULT;
ALTER TABLE "tasks" ALTER COLUMN "status_task" TYPE "TaskStatus_new" USING ("status_task"::text::"TaskStatus_new");
ALTER TYPE "TaskStatus" RENAME TO "TaskStatus_old";
ALTER TYPE "TaskStatus_new" RENAME TO "TaskStatus";
DROP TYPE "public"."TaskStatus_old";
ALTER TABLE "tasks" ALTER COLUMN "status_task" SET DEFAULT 'DRAFT';
COMMIT;

-- AlterTable
ALTER TABLE "applications" ALTER COLUMN "motivation_message" SET DEFAULT '',
ALTER COLUMN "agreed_amount" SET DATA TYPE INTEGER;

-- AlterTable
ALTER TABLE "cvs" ALTER COLUMN "biography_cv" SET DEFAULT '';

-- AlterTable
ALTER TABLE "experiences" ALTER COLUMN "activity" SET DEFAULT '';

-- AlterTable
ALTER TABLE "offers" ALTER COLUMN "min_budget_offer" SET DATA TYPE INTEGER,
ALTER COLUMN "max_budget_offer" SET DATA TYPE INTEGER,
ALTER COLUMN "currency_offer" SET DEFAULT 'XOF';

-- AlterTable
ALTER TABLE "skills" ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "created_at_task" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "min_budget_task" DROP NOT NULL,
ALTER COLUMN "min_budget_task" SET DATA TYPE INTEGER,
ALTER COLUMN "max_budget_task" DROP NOT NULL,
ALTER COLUMN "max_budget_task" SET DATA TYPE INTEGER,
DROP COLUMN "required_level_task",
ADD COLUMN     "required_level_task" "RequiredLevel",
ALTER COLUMN "places_count_task" SET DEFAULT 1;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "is_admin" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "applications_task_id_application_status_idx" ON "applications"("task_id", "application_status");

-- CreateIndex
CREATE INDEX "job_profiles_collaborator_id_rank_profil_idx" ON "job_profiles"("collaborator_id", "rank_profil");

-- CreateIndex
CREATE INDEX "offers_delegator_id_created_at_offer_idx" ON "offers"("delegator_id", "created_at_offer");

-- CreateIndex
CREATE INDEX "sessions_token_hash_session_idx" ON "sessions"("token_hash_session");

-- CreateIndex
CREATE INDEX "tasks_status_task_deadline_task_idx" ON "tasks"("status_task", "deadline_task");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_offer_id_name_task_key" ON "tasks"("offer_id", "name_task");
