-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('SENT', 'ACCEPTED', 'REFUSED', 'DECLINED', 'WITHDRAWN', 'EXPIRED');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "last_name" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "profession" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "accept_cgu" BOOLEAN NOT NULL,
    "is_suspended" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delegators" (
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "delegators_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "collaborators" (
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "collaborators_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "attempted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" SERIAL NOT NULL,
    "login_attempt_id" INTEGER NOT NULL,
    "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invalidate_session_at" TIMESTAMP(3),
    "token_hash_session" TEXT,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offers" (
    "id" SERIAL NOT NULL,
    "delegator_id" INTEGER NOT NULL,
    "name_offer" TEXT NOT NULL,
    "min_budget_offer" DECIMAL(12,2) NOT NULL,
    "max_budget_offer" DECIMAL(12,2) NOT NULL,
    "currency_offer" TEXT NOT NULL,
    "created_at_offer" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "description_offer" TEXT,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" SERIAL NOT NULL,
    "offer_id" INTEGER NOT NULL,
    "name_task" TEXT NOT NULL,
    "description_task" TEXT NOT NULL,
    "deadline_task" TIMESTAMP(3) NOT NULL,
    "status_task" "TaskStatus" NOT NULL DEFAULT 'DRAFT',
    "min_budget_task" DECIMAL(12,2) NOT NULL,
    "max_budget_task" DECIMAL(12,2) NOT NULL,
    "required_level_task" TEXT NOT NULL,
    "places_count_task" INTEGER NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" SERIAL NOT NULL,
    "task_id" INTEGER,
    "name_file" TEXT NOT NULL,
    "type_file" TEXT NOT NULL,
    "size_file" INTEGER NOT NULL,
    "path_file" TEXT NOT NULL,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skills" (
    "id" SERIAL NOT NULL,
    "name_skill" TEXT NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_skills" (
    "task_id" INTEGER NOT NULL,
    "skill_id" INTEGER NOT NULL,

    CONSTRAINT "task_skills_pkey" PRIMARY KEY ("task_id","skill_id")
);

-- CreateTable
CREATE TABLE "applications" (
    "collaborator_id" INTEGER NOT NULL,
    "task_id" INTEGER NOT NULL,
    "motivation_message" TEXT NOT NULL,
    "application_status" "ApplicationStatus" NOT NULL DEFAULT 'SENT',
    "application_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "application_decision_date" TIMESTAMP(3),
    "reason_for_rejection" TEXT,
    "agreed_amount" DECIMAL(12,2),
    "employee_response_date" TIMESTAMP(3),
    "application_withdrawal_date" TIMESTAMP(3),

    CONSTRAINT "applications_pkey" PRIMARY KEY ("collaborator_id","task_id")
);

-- CreateTable
CREATE TABLE "cvs" (
    "id" SERIAL NOT NULL,
    "collaborator_id" INTEGER NOT NULL,
    "function_cv" TEXT NOT NULL,
    "biography_cv" TEXT NOT NULL,

    CONSTRAINT "cvs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiences" (
    "id" SERIAL NOT NULL,
    "cv_id" INTEGER NOT NULL,
    "name_exp" TEXT NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3),
    "activity" TEXT NOT NULL,

    CONSTRAINT "experiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cv_skills" (
    "cv_id" INTEGER NOT NULL,
    "skill_id" INTEGER NOT NULL,
    "function_skill" TEXT NOT NULL,

    CONSTRAINT "cv_skills_pkey" PRIMARY KEY ("cv_id","skill_id")
);

-- CreateTable
CREATE TABLE "job_profiles" (
    "id" SERIAL NOT NULL,
    "collaborator_id" INTEGER NOT NULL,
    "titled_profil" TEXT NOT NULL,
    "rank_profil" INTEGER NOT NULL,

    CONSTRAINT "job_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quizzes" (
    "id" SERIAL NOT NULL,
    "task_id" INTEGER NOT NULL,
    "title_quiz" TEXT NOT NULL,

    CONSTRAINT "quizzes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" SERIAL NOT NULL,
    "quiz_id" INTEGER NOT NULL,
    "enonce" TEXT NOT NULL,
    "duree_question" INTEGER NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "options" (
    "id" SERIAL NOT NULL,
    "question_id" INTEGER NOT NULL,
    "titled_option" TEXT NOT NULL,
    "is_correct" BOOLEAN NOT NULL,

    CONSTRAINT "options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" SERIAL NOT NULL,
    "quiz_id" INTEGER NOT NULL,
    "collaborator_id" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMP(3),
    "score" INTEGER,

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_OptionToQuizAttempt" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_OptionToQuizAttempt_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "login_attempts_user_id_attempted_at_idx" ON "login_attempts"("user_id", "attempted_at");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_login_attempt_id_key" ON "sessions"("login_attempt_id");

-- CreateIndex
CREATE UNIQUE INDEX "skills_name_skill_key" ON "skills"("name_skill");

-- CreateIndex
CREATE UNIQUE INDEX "cvs_collaborator_id_key" ON "cvs"("collaborator_id");

-- CreateIndex
CREATE UNIQUE INDEX "quizzes_task_id_key" ON "quizzes"("task_id");

-- CreateIndex
CREATE INDEX "_OptionToQuizAttempt_B_index" ON "_OptionToQuizAttempt"("B");

-- AddForeignKey
ALTER TABLE "delegators" ADD CONSTRAINT "delegators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborators" ADD CONSTRAINT "collaborators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_login_attempt_id_fkey" FOREIGN KEY ("login_attempt_id") REFERENCES "login_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_delegator_id_fkey" FOREIGN KEY ("delegator_id") REFERENCES "delegators"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_skills" ADD CONSTRAINT "task_skills_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_skills" ADD CONSTRAINT "task_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_collaborator_id_fkey" FOREIGN KEY ("collaborator_id") REFERENCES "collaborators"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cvs" ADD CONSTRAINT "cvs_collaborator_id_fkey" FOREIGN KEY ("collaborator_id") REFERENCES "collaborators"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_cv_id_fkey" FOREIGN KEY ("cv_id") REFERENCES "cvs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cv_skills" ADD CONSTRAINT "cv_skills_cv_id_fkey" FOREIGN KEY ("cv_id") REFERENCES "cvs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cv_skills" ADD CONSTRAINT "cv_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_profiles" ADD CONSTRAINT "job_profiles_collaborator_id_fkey" FOREIGN KEY ("collaborator_id") REFERENCES "collaborators"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "options" ADD CONSTRAINT "options_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_collaborator_id_fkey" FOREIGN KEY ("collaborator_id") REFERENCES "collaborators"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_OptionToQuizAttempt" ADD CONSTRAINT "_OptionToQuizAttempt_A_fkey" FOREIGN KEY ("A") REFERENCES "options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_OptionToQuizAttempt" ADD CONSTRAINT "_OptionToQuizAttempt_B_fkey" FOREIGN KEY ("B") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
